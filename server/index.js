require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const path = require('path');
const connectDB = require('./config/db');
const errorHandler = require('./middleware/errorHandler');
const { createRateLimiter } = require('./middleware/rateLimit');
const { initializeFirebase } = require('./config/firebase');

// Route imports
const customerAuthRoutes = require('./routes/customerAuthRoutes');
const adminAuthRoutes = require('./routes/adminAuthRoutes');
const productRoutes = require('./routes/productRoutes');
const orderRoutes = require('./routes/orderRoutes');

const Settings = require('./models/Settings');
const { protectAdmin } = require('./middleware/adminAuth');
const {
  adminGetProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  deleteProductImage,
} = require('./controllers/productController');
const {
  adminGetOrders,
  updateOrderStatus,
  deleteOrder,
  getAnalytics,
  sendTrackingLink,
} = require('./controllers/orderController');
const {
  getShopSettings,
  updateShopSettings,
  addGalleryImage,
  removeGalleryImage,
} = require('./controllers/settingsController');
const { upload } = require('./config/s3');

// Validate critical configuration
if (process.env.NODE_ENV === 'production') {
  const weakAdminSecret =
    !process.env.ADMIN_JWT_SECRET || process.env.ADMIN_JWT_SECRET.includes('change_in_production');
  if (weakAdminSecret) {
    console.error('❌ FATAL: ADMIN_JWT_SECRET is missing or still using the default placeholder in production.');
    process.exit(1);
  }
}

initializeFirebase();

const app = express();
app.set('trust proxy', 1);

// Security middleware
app.use(
  helmet({
    crossOriginResourcePolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  })
);

// Request logging (compact)
if (process.env.NODE_ENV !== 'test') {
  app.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
    next();
  });
}

// Strict CORS allowlist
const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/$/, '');
      if (allowedOrigins.includes(normalized)) {
        return callback(null, true);
      }
      if (process.env.NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalized)) {
        return callback(null, true);
      }
      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
  })
);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Serve static local uploads (fallback when AWS S3 is not configured)
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Rate limiters
const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 40,
  message: 'Too many authentication attempts, please try again later.',
});

// Health check
app.get('/api/health', (req, res) => res.json({ status: 'ok', timestamp: new Date() }));

// Shop info (public)
app.get('/api/shop-info', async (req, res, next) => {
  try {
    let settings = await Settings.findOne();
    if (!settings) settings = await Settings.create({});
    res.json({
      success: true,
      shop: {
        name: settings.shopName,
        tagline: "Premium Men's Clothing",
        lat: settings.lat,
        lng: settings.lng,
        address: settings.address,
        phone: settings.phone,
        email: settings.email,
        instagram: settings.instagram,
        galleryImages: settings.galleryImages || [],
        hours: 'Mon-Sat: 10am - 9pm, Sun: 12pm - 7pm',
      },
    });
  } catch (error) {
    next(error);
  }
});

// Public & Customer API routes
app.use('/api/auth', authLimiter, customerAuthRoutes);
app.use('/api/admin/auth', authLimiter, adminAuthRoutes);
app.use('/api/products', productRoutes);
app.use('/api/orders', orderRoutes);

// Admin product routes
app.get('/api/admin/products', protectAdmin, adminGetProducts);
app.post('/api/admin/products', protectAdmin, upload.array('images', 5), createProduct);
app.put('/api/admin/products/:id', protectAdmin, upload.array('images', 5), updateProduct);
app.delete('/api/admin/products/:id', protectAdmin, deleteProduct);
app.delete('/api/admin/products/:id/images/:imageIndex', protectAdmin, deleteProductImage);

// Admin order routes
app.get('/api/admin/orders', protectAdmin, adminGetOrders);
app.patch('/api/admin/orders/:id/status', protectAdmin, updateOrderStatus);
app.post('/api/admin/orders/:id/send-tracking-link', protectAdmin, sendTrackingLink);
app.delete('/api/admin/orders/:id', protectAdmin, deleteOrder);
app.get('/api/admin/analytics', protectAdmin, getAnalytics);

// Admin shop settings & gallery
app.get('/api/admin/settings', protectAdmin, getShopSettings);
app.put('/api/admin/settings', protectAdmin, updateShopSettings);
app.post('/api/admin/gallery', protectAdmin, upload.single('image'), addGalleryImage);
app.delete('/api/admin/gallery/:id', protectAdmin, removeGalleryImage);

// 404 handler
app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Route not found' });
});

// Error handler
app.use(errorHandler);

const PORT = process.env.PORT || 5001;

const startServer = async () => {
  await connectDB();
  return app.listen(PORT, () => {
    console.log(`🚀 Server running on port ${PORT} in ${process.env.NODE_ENV || 'development'} mode`);
    console.log(`📦 Customer Auth: GET  /api/auth/me`);
    console.log(`🔐 Admin Auth:    POST /api/admin/auth/login`);
    console.log(`🏥 Health Check:  GET  /api/health`);
  });
};

if (require.main === module) {
  startServer().catch((err) => {
    console.error('❌ Failed to start server:', err);
    process.exit(1);
  });
}

module.exports = { app, startServer };
