const mongoose = require('mongoose');
const asyncHandler = require('express-async-handler');
const Order = require('../models/Order');
const Product = require('../models/Product');
const {
  sendNewOrderNotification,
  sendOrderCancelledNotification,
  sendTrackingLinkNotification,
} = require('../services/whatsappService');

const restoreOrderStock = async (items) => {
  await Promise.all(
    items.map((item) =>
      Product.findByIdAndUpdate(item.product || item.productId, {
        $inc: { stock: item.quantity },
      })
    )
  );
};

// @desc  Place a new order (customer)
// @route POST /api/orders
// @access Private (Customer)
const placeOrder = asyncHandler(async (req, res) => {
  const { items, customerDetails, paymentMethod, notes } = req.body;

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ success: false, message: 'No items in order' });
  }

  if (
    !customerDetails ||
    !customerDetails.phone ||
    !customerDetails.address?.street ||
    !customerDetails.address?.city ||
    !customerDetails.address?.state ||
    !customerDetails.address?.postalCode
  ) {
    return res.status(400).json({ success: false, message: 'Complete customer phone and shipping address are required' });
  }

  let totalAmount = 0;
  const enrichedItems = [];
  const decremented = [];

  try {
    for (const item of items) {
      const qty = parseInt(item.quantity, 10);
      if (!item.productId || Number.isNaN(qty) || qty < 1) {
        const err = new Error('Each order item must specify a valid productId and positive quantity');
        err.statusCode = 400;
        throw err;
      }

      // Atomic stock decrement prevents overselling under concurrency
      const product = await Product.findOneAndUpdate(
        { _id: item.productId, isActive: true, stock: { $gte: qty } },
        { $inc: { stock: -qty } },
        { new: true }
      );

      if (!product) {
        const existing = await Product.findById(item.productId);
        const msg =
          !existing || !existing.isActive
            ? `Product not found: ${item.productId}`
            : `Insufficient stock for ${existing.title}`;
        const err = new Error(msg);
        err.statusCode = 400;
        throw err;
      }

      decremented.push({ product: product._id, quantity: qty });
      totalAmount += product.price * qty;
      enrichedItems.push({
        product: product._id,
        title: product.title,
        price: product.price,
        quantity: qty,
        size: item.size,
        color: item.color,
        image: product.images[0]?.url || '',
      });
    }

    const order = await Order.create({
      customer: req.customer._id,
      customerDetails: {
        name: customerDetails.name || req.customer.name,
        email: customerDetails.email || req.customer.email,
        phone: customerDetails.phone,
        address: customerDetails.address,
      },
      items: enrichedItems,
      totalAmount,
      paymentMethod: paymentMethod || 'cod',
      notes,
      statusHistory: [{ status: 'pending' }],
    });

    try {
      const notifResult = await sendNewOrderNotification(order);
      order.whatsappNotified = notifResult.success;
      await order.save();
    } catch (err) {
      console.error('WhatsApp notification error:', err.message);
    }

    res.status(201).json({ success: true, order });
  } catch (error) {
    if (decremented.length > 0) {
      await restoreOrderStock(decremented).catch((rollbackErr) =>
        console.error('Stock rollback error:', rollbackErr.message)
      );
    }
    throw error;
  }
});

// @desc  Get customer's own orders
// @route GET /api/orders/my
// @access Private (Customer)
const getMyOrders = asyncHandler(async (req, res) => {
  const orders = await Order.find({ customer: req.customer._id })
    .sort('-createdAt')
    .populate('items.product', 'title images');

  res.json({ success: true, orders });
});

// @desc  Get single order for customer (supports Mongo _id or human orderId)
// @route GET /api/orders/:id
// @access Private (Customer)
const getMyOrder = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = mongoose.Types.ObjectId.isValid(id)
    ? { _id: id, customer: req.customer._id }
    : { orderId: id, customer: req.customer._id };

  const order = await Order.findOne(query);
  if (!order) {
    return res.status(404).json({ success: false, message: 'Order not found' });
  }
  res.json({ success: true, order });
});

// @desc  Cancel order (customer)
// @route PATCH /api/orders/:id/cancel
// @access Private (Customer)
const cancelOrder = asyncHandler(async (req, res) => {
  const order = await Order.findOne({ _id: req.params.id, customer: req.customer._id });
  if (!order) {
    return res.status(404).json({ success: false, message: 'Order not found' });
  }

  if (!['pending', 'confirmed'].includes(order.status)) {
    return res.status(400).json({ success: false, message: 'Order cannot be cancelled at this stage' });
  }

  order.status = 'cancelled';
  order.cancelledBy = 'customer';
  order.statusHistory.push({ status: 'cancelled', note: 'Cancelled by customer' });
  await order.save();

  await restoreOrderStock(order.items);

  try {
    await sendOrderCancelledNotification(order);
  } catch (err) {
    console.error('WhatsApp cancel notification error:', err.message);
  }

  res.json({ success: true, message: 'Order cancelled successfully', order });
});

// ========== ADMIN ORDER CONTROLLERS ==========

// @desc  Get all orders (admin)
// @route GET /api/admin/orders
// @access Private (Admin)
const adminGetOrders = asyncHandler(async (req, res) => {
  const { status, page = 1, limit = 20, startDate, endDate } = req.query;
  const query = {};

  if (status && typeof status === 'string') query.status = status;
  if (startDate || endDate) {
    query.createdAt = {};
    if (startDate) query.createdAt.$gte = new Date(startDate);
    if (endDate) query.createdAt.$lte = new Date(endDate);
  }

  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 20));
  const skip = (safePage - 1) * safeLimit;

  const [orders, total] = await Promise.all([
    Order.find(query)
      .sort('-createdAt')
      .skip(skip)
      .limit(safeLimit)
      .populate('customer', 'name email'),
    Order.countDocuments(query),
  ]);

  res.json({
    success: true,
    orders,
    pagination: { total, page: safePage, pages: Math.ceil(total / safeLimit) },
  });
});

// @desc  Update order status (admin)
// @route PATCH /api/admin/orders/:id/status
// @access Private (Admin)
const updateOrderStatus = asyncHandler(async (req, res) => {
  const { status, note } = req.body;
  const validStatuses = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'];

  if (!validStatuses.includes(status)) {
    return res.status(400).json({ success: false, message: 'Invalid status' });
  }

  const order = await Order.findById(req.params.id);
  if (!order) {
    return res.status(404).json({ success: false, message: 'Order not found' });
  }

  if (order.status === 'cancelled') {
    return res.status(400).json({ success: false, message: 'Cancelled orders cannot be modified' });
  }

  const previousStatus = order.status;
  order.status = status;
  if (status === 'cancelled') order.cancelledBy = 'shopkeeper';
  order.statusHistory.push({ status, note: note || '' });
  await order.save();

  if (status === 'cancelled' && previousStatus !== 'cancelled') {
    await restoreOrderStock(order.items);
    try {
      await sendOrderCancelledNotification(order);
    } catch (err) {
      console.error('WhatsApp cancel notification error:', err.message);
    }
  }

  res.json({ success: true, order });
});

// @desc  Delete order (admin)
// @route DELETE /api/admin/orders/:id
// @access Private (Admin)
const deleteOrder = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (!order) {
    return res.status(404).json({ success: false, message: 'Order not found' });
  }

  await Order.findByIdAndDelete(req.params.id);
  res.json({ success: true, message: 'Order deleted successfully' });
});

// @desc  Get analytics dashboard data
// @route GET /api/admin/analytics
// @access Private (Admin)
const getAnalytics = asyncHandler(async (req, res) => {
  const { period = 'monthly' } = req.query;
  const now = new Date();
  let startDate;
  let groupFormat;

  if (period === 'weekly') {
    startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    groupFormat = '%Y-%m-%d';
  } else if (period === 'monthly') {
    startDate = new Date(now.getFullYear(), now.getMonth() - 11, 1);
    groupFormat = '%Y-%m';
  } else {
    startDate = new Date(now.getFullYear() - 4, 0, 1);
    groupFormat = '%Y';
  }

  const [salesData, statusBreakdown, totalStats, recentOrders] = await Promise.all([
    Order.aggregate([
      { $match: { createdAt: { $gte: startDate }, status: { $ne: 'cancelled' } } },
      {
        $group: {
          _id: { $dateToString: { format: groupFormat, date: '$createdAt' } },
          revenue: { $sum: '$totalAmount' },
          orders: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Order.aggregate([
      { $match: { createdAt: { $gte: startDate } } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Order.aggregate([
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: { $cond: [{ $ne: ['$status', 'cancelled'] }, '$totalAmount', 0] } },
          totalOrders: { $sum: 1 },
          deliveredOrders: { $sum: { $cond: [{ $eq: ['$status', 'delivered'] }, 1, 0] } },
          pendingOrders: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } },
          cancelledOrders: { $sum: { $cond: [{ $eq: ['$status', 'cancelled'] }, 1, 0] } },
        },
      },
    ]),
    Order.find().sort('-createdAt').limit(5).populate('customer', 'name email'),
  ]);

  const totals = totalStats[0] || {
    totalRevenue: 0,
    totalOrders: 0,
    deliveredOrders: 0,
    pendingOrders: 0,
    cancelledOrders: 0,
  };

  const nonCancelled = totals.totalOrders - totals.cancelledOrders;
  totals.successRate = nonCancelled > 0 ? (totals.deliveredOrders / nonCancelled) * 100 : 0;

  res.json({
    success: true,
    analytics: {
      salesData,
      statusBreakdown,
      totals,
      recentOrders,
      period,
    },
  });
});

// @desc  Verify order delivery checklist
// @route PATCH /api/orders/:id/verify
// @access Private (Customer)
const verifyOrderDelivery = asyncHandler(async (req, res) => {
  const { isQualityVerified, isSizeVerified, isIntegrityVerified, deliveryStatus } = req.body;
  const order = await Order.findOne({ _id: req.params.id, customer: req.customer._id });

  if (!order) {
    return res.status(404).json({ success: false, message: 'Order not found' });
  }

  if (!['shipped', 'delivered'].includes(order.status)) {
    return res.status(400).json({ success: false, message: 'Order must be shipped before verification' });
  }

  const allowedDeliveryStatuses = ['pending', 'delivered', 'not_received'];
  const nextDeliveryStatus = allowedDeliveryStatuses.includes(deliveryStatus)
    ? deliveryStatus
    : 'delivered';

  order.customerDeliveryStatus = nextDeliveryStatus;

  if (nextDeliveryStatus === 'delivered') {
    const quality = !!isQualityVerified;
    const size = !!isSizeVerified;
    const integrity = !!isIntegrityVerified;

    if (!quality || !size || !integrity) {
      return res.status(400).json({
        success: false,
        message: 'All verification checks (quality, size, integrity) must be confirmed',
      });
    }

    order.verificationChecklist = {
      isQualityVerified: quality,
      isSizeVerified: size,
      isIntegrityVerified: integrity,
      verifiedAt: new Date(),
    };
    order.isVerified = true;

    if (order.status !== 'delivered') {
      order.status = 'delivered';
      order.statusHistory.push({ status: 'delivered', note: 'Verified by customer' });
    }
  } else {
    order.isVerified = false;
    order.statusHistory.push({
      status: order.status,
      note:
        nextDeliveryStatus === 'not_received'
          ? 'Customer reported delivery discrepancy (not received)'
          : 'Customer marked delivery as still pending',
    });
  }

  await order.save();
  res.json({ success: true, message: 'Status updated successfully', order });
});

const sendTrackingLink = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id);

  if (!order) {
    return res.status(404).json({ success: false, message: 'Order not found' });
  }

  const configuredOrigin = (process.env.CLIENT_URL || '').split(',')[0].trim();
  const baseUrl = (configuredOrigin || req.get('origin') || 'http://localhost:5173').replace(/\/$/, '');
  const trackingUrl = `${baseUrl}/orders?orderId=${order.orderId}`;

  const result = await sendTrackingLinkNotification(order, trackingUrl);

  if (result.success) {
    res.json({ success: true, message: 'Tracking link dispatched to customer' });
  } else {
    res.status(500).json({ success: false, message: 'Failed to send WhatsApp notification' });
  }
});

module.exports = {
  placeOrder,
  getMyOrders,
  getMyOrder,
  cancelOrder,
  adminGetOrders,
  updateOrderStatus,
  deleteOrder,
  getAnalytics,
  verifyOrderDelivery,
  sendTrackingLink,
};
