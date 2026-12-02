const Product = require('../models/Product');
const { deleteUploadedFile } = require('../config/s3');
const asyncHandler = require('express-async-handler');

const ALLOWED_SORTS = new Set(['-createdAt', 'createdAt', 'price', '-price', '-averageRating']);

const parseJsonField = (value, fieldName, fallback) => {
  if (value === undefined || value === null || value === '') return fallback;
  if (Array.isArray(value)) return value;
  try {
    return JSON.parse(value);
  } catch {
    const err = new Error(`Invalid JSON format for ${fieldName}`);
    err.statusCode = 400;
    throw err;
  }
};

const getBaseUrl = (req) => {
  if (process.env.BACKEND_URL) return process.env.BACKEND_URL.replace(/\/$/, '');
  return `${req.protocol}://${req.get('host')}`;
};

// @desc  Get all products (public)
// @route GET /api/products
// @access Public
const getProducts = asyncHandler(async (req, res) => {
  const { category, subCategory, search, page = 1, limit = 12, sort = '-createdAt' } = req.query;
  const query = { isActive: true };

  if (category && typeof category === 'string') query.category = category;
  if (subCategory && typeof subCategory === 'string') query.subCategory = subCategory;
  if (search && typeof search === 'string') query.$text = { $search: search };

  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 12));
  const safeSort = ALLOWED_SORTS.has(sort) ? sort : '-createdAt';

  const skip = (safePage - 1) * safeLimit;
  const [products, total] = await Promise.all([
    Product.find(query).sort(safeSort).skip(skip).limit(safeLimit),
    Product.countDocuments(query),
  ]);

  res.json({
    success: true,
    products,
    pagination: {
      total,
      page: safePage,
      pages: Math.ceil(total / safeLimit),
      limit: safeLimit,
    },
  });
});

// @desc  Get single product (public)
// @route GET /api/products/:id
// @access Public
const getProduct = asyncHandler(async (req, res) => {
  const product = await Product.findOne({ _id: req.params.id, isActive: true });
  if (!product) {
    return res.status(404).json({ success: false, message: 'Product not found' });
  }
  res.json({ success: true, product });
});

// @desc  Create product
// @route POST /api/admin/products
// @access Private (Admin)
const createProduct = asyncHandler(async (req, res) => {
  const { title, description, price, category, subCategory, sizes, colors, stock, tags, isActive } = req.body;

  const parsedPrice = parseFloat(price);
  if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
    return res.status(400).json({ success: false, message: 'Valid non-negative price is required' });
  }

  const baseUrl = getBaseUrl(req);
  const images = req.files
    ? req.files.map((file) => ({
        url: file.location || `${baseUrl}/uploads/${file.filename}`,
        key: file.key || file.filename,
      }))
    : [];

  const product = await Product.create({
    title,
    description,
    price: parsedPrice,
    category,
    subCategory: subCategory || '',
    sizes: parseJsonField(sizes, 'sizes', []),
    colors: parseJsonField(colors, 'colors', []),
    stock: Math.max(0, parseInt(stock, 10) || 0),
    tags: parseJsonField(tags, 'tags', []),
    isActive: isActive !== undefined ? isActive === true || isActive === 'true' : true,
    images,
  });

  res.status(201).json({ success: true, product });
});

// @desc  Update product
// @route PUT /api/admin/products/:id
// @access Private (Admin)
const updateProduct = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product) {
    return res.status(404).json({ success: false, message: 'Product not found' });
  }

  const { title, description, price, category, subCategory, sizes, colors, stock, tags, isActive } = req.body;

  let images = product.images;
  if (req.files && req.files.length > 0) {
    const baseUrl = getBaseUrl(req);
    const newImages = req.files.map((file) => ({
      url: file.location || `${baseUrl}/uploads/${file.filename}`,
      key: file.key || file.filename,
    }));
    images = [...images, ...newImages];
  }

  const nextPrice =
    price !== undefined && price !== '' ? parseFloat(price) : product.price;
  if (Number.isNaN(nextPrice) || nextPrice < 0) {
    return res.status(400).json({ success: false, message: 'Price must be a valid non-negative number' });
  }

  const nextStock =
    stock !== undefined && stock !== '' ? Math.max(0, parseInt(stock, 10)) : product.stock;

  const updatedProduct = await Product.findByIdAndUpdate(
    req.params.id,
    {
      title: title || product.title,
      description: description || product.description,
      price: nextPrice,
      category: category || product.category,
      subCategory: subCategory !== undefined ? subCategory : product.subCategory,
      sizes: sizes !== undefined ? parseJsonField(sizes, 'sizes', product.sizes) : product.sizes,
      colors: colors !== undefined ? parseJsonField(colors, 'colors', product.colors) : product.colors,
      stock: Number.isNaN(nextStock) ? product.stock : nextStock,
      tags: tags !== undefined ? parseJsonField(tags, 'tags', product.tags) : product.tags,
      isActive:
        isActive !== undefined ? isActive === true || isActive === 'true' : product.isActive,
      images,
    },
    { new: true, runValidators: true }
  );

  res.json({ success: true, product: updatedProduct });
});

// @desc  Delete product
// @route DELETE /api/admin/products/:id
// @access Private (Admin)
const deleteProduct = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product) {
    return res.status(404).json({ success: false, message: 'Product not found' });
  }

  if (product.images && product.images.length > 0) {
    await Promise.allSettled(
      product.images.filter((img) => img.key).map((img) => deleteUploadedFile(img.key))
    );
  }

  await product.deleteOne();
  res.json({ success: true, message: 'Product deleted successfully' });
});

// @desc  Delete product image
// @route DELETE /api/admin/products/:id/images/:imageIndex
// @access Private (Admin)
const deleteProductImage = asyncHandler(async (req, res) => {
  const product = await Product.findById(req.params.id);
  if (!product) {
    return res.status(404).json({ success: false, message: 'Product not found' });
  }

  const imageIndex = parseInt(req.params.imageIndex, 10);
  const image = product.images[imageIndex];

  if (!image) {
    return res.status(404).json({ success: false, message: 'Image not found' });
  }

  if (image.key) {
    await deleteUploadedFile(image.key);
  }

  product.images.splice(imageIndex, 1);
  await product.save();

  res.json({ success: true, product });
});

// @desc  Get all products for admin (including inactive)
// @route GET /api/admin/products
// @access Private (Admin)
const adminGetProducts = asyncHandler(async (req, res) => {
  const { page = 1, limit = 20, category, subCategory, search } = req.query;
  const query = {};
  if (category && typeof category === 'string') query.category = category;
  if (subCategory && typeof subCategory === 'string') query.subCategory = subCategory;
  if (search && typeof search === 'string') query.$text = { $search: search };

  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.min(50, Math.max(1, parseInt(limit, 10) || 20));
  const skip = (safePage - 1) * safeLimit;

  const [products, total] = await Promise.all([
    Product.find(query).sort('-createdAt').skip(skip).limit(safeLimit),
    Product.countDocuments(query),
  ]);

  res.json({
    success: true,
    products,
    pagination: { total, page: safePage, pages: Math.ceil(total / safeLimit) },
  });
});

// @desc  Create product review
// @route POST /api/products/:id/reviews
// @access Private (Customer)
const createProductReview = asyncHandler(async (req, res) => {
  const { rating, comment } = req.body;
  const numRating = Number(rating);

  if (!numRating || numRating < 1 || numRating > 5) {
    return res.status(400).json({ success: false, message: 'Rating must be between 1 and 5' });
  }
  if (!comment || typeof comment !== 'string' || !comment.trim()) {
    return res.status(400).json({ success: false, message: 'Review comment is required' });
  }

  const product = await Product.findById(req.params.id);
  if (!product) {
    return res.status(404).json({ success: false, message: 'Product not found' });
  }

  const alreadyReviewed = product.reviews.find(
    (r) => r.user.toString() === req.customer._id.toString()
  );

  if (alreadyReviewed) {
    return res.status(400).json({ success: false, message: 'Product already reviewed' });
  }

  const review = {
    name: req.customer.name,
    rating: numRating,
    comment: comment.trim(),
    user: req.customer._id,
  };

  product.reviews.push(review);
  product.numReviews = product.reviews.length;
  product.averageRating =
    product.reviews.reduce((acc, item) => item.rating + acc, 0) / product.reviews.length;

  await product.save();
  res.status(201).json({ success: true, message: 'Review added' });
});

module.exports = {
  getProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  deleteProductImage,
  adminGetProducts,
  createProductReview,
};
