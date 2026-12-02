const Customer = require('../models/Customer');
const asyncHandler = require('express-async-handler');

// @desc  Sync customer profile details after Firebase registration
// @route POST /api/auth/register
// @access Private (Firebase)
const register = asyncHandler(async (req, res) => {
  const { name, phone } = req.body;

  if (req.customer) {
    if (name && typeof name === 'string') req.customer.name = name.trim();
    if (phone && typeof phone === 'string') req.customer.phone = phone.trim();
    await req.customer.save();
  }

  res.status(200).json({
    success: true,
    customer: {
      _id: req.customer._id,
      name: req.customer.name,
      email: req.customer.email,
      phone: req.customer.phone,
    },
  });
});

// @desc  Get current customer profile
// @route GET /api/auth/me
// @access Private (Firebase)
const getMe = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    customer: {
      _id: req.customer._id,
      name: req.customer.name,
      email: req.customer.email,
      phone: req.customer.phone,
      createdAt: req.customer.createdAt,
    },
  });
});

module.exports = { register, getMe };
