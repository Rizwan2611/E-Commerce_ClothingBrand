const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const Shopkeeper = require('../models/Shopkeeper');
const { OAuth2Client } = require('google-auth-library');
const asyncHandler = require('express-async-handler');

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const generateAdminToken = (id) => {
  if (!process.env.ADMIN_JWT_SECRET) {
    throw new Error('ADMIN_JWT_SECRET is not configured');
  }
  return jwt.sign({ id, role: 'shopkeeper' }, process.env.ADMIN_JWT_SECRET, {
    expiresIn: process.env.ADMIN_JWT_EXPIRES_IN || '1d',
  });
};

const safeCompare = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

// @desc  Login shopkeeper (admin only route)
// @route POST /api/admin/auth/login
// @access Public
const adminLogin = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ success: false, message: 'Email and password are required' });
  }

  const shopkeeper = await Shopkeeper.findOne({ email: email.toLowerCase().trim() }).select('+password');
  if (!shopkeeper || !(await shopkeeper.comparePassword(password))) {
    return res.status(401).json({ success: false, message: 'Invalid admin credentials' });
  }

  if (!shopkeeper.isActive) {
    return res.status(403).json({ success: false, message: 'Admin account deactivated' });
  }

  const token = generateAdminToken(shopkeeper._id);

  res.json({
    success: true,
    token,
    shopkeeper: {
      _id: shopkeeper._id,
      name: shopkeeper.name,
      email: shopkeeper.email,
      role: shopkeeper.role,
    },
  });
});

// @desc  Register shopkeeper (requires ADMIN_SIGNUP_KEY)
// @route POST /api/admin/auth/register
// @access Invite-only
const adminRegister = asyncHandler(async (req, res) => {
  const configuredKey = process.env.ADMIN_SIGNUP_KEY;
  if (!configuredKey) {
    return res.status(403).json({
      success: false,
      message: 'Public admin registration is disabled. Contact the store owner.',
    });
  }

  const { name, email, password, contact, inviteKey } = req.body;
  if (!inviteKey || !safeCompare(inviteKey, configuredKey)) {
    return res.status(403).json({ success: false, message: 'Invalid admin invite key' });
  }

  if (!email || !password || !name) {
    return res.status(400).json({ success: false, message: 'Name, email and password are required' });
  }

  if (password.length < 6) {
    return res.status(400).json({ success: false, message: 'Password must be at least 6 characters' });
  }

  const normalizedEmail = email.toLowerCase().trim();
  const existing = await Shopkeeper.findOne({ email: normalizedEmail });
  if (existing) {
    return res.status(400).json({ success: false, message: 'Admin account already exists with this email' });
  }

  const shopkeeper = await Shopkeeper.create({
    name,
    email: normalizedEmail,
    password,
    phone: contact || '',
    role: 'shopkeeper',
    isActive: true,
  });

  const token = generateAdminToken(shopkeeper._id);

  res.status(201).json({
    success: true,
    token,
    shopkeeper: {
      _id: shopkeeper._id,
      name: shopkeeper.name,
      email: shopkeeper.email,
      role: shopkeeper.role,
    },
  });
});

// @desc  Google Login for admin (existing shopkeepers or ADMIN_ALLOWED_EMAILS only)
// @route POST /api/admin/auth/google
// @access Restricted
const adminGoogleLogin = asyncHandler(async (req, res) => {
  const { token } = req.body;
  if (!token) {
    return res.status(400).json({ success: false, message: 'No Google token provided' });
  }

  if (!process.env.GOOGLE_CLIENT_ID) {
    return res.status(503).json({ success: false, message: 'Google Admin OAuth is not configured' });
  }

  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: token,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    if (!payload?.email || !payload.email_verified) {
      return res.status(401).json({ success: false, message: 'Verified Google email is required' });
    }

    const email = payload.email.toLowerCase().trim();
    const name = payload.name || email.split('@')[0];
    const googleId = payload.sub;

    const allowedEmails = (process.env.ADMIN_ALLOWED_EMAILS || '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);

    let shopkeeper = await Shopkeeper.findOne({ email });

    if (!shopkeeper) {
      if (!allowedEmails.includes(email)) {
        return res.status(403).json({
          success: false,
          message: 'This Google account is not authorized for admin access',
        });
      }

      const randomPassword = crypto.randomBytes(24).toString('hex');
      shopkeeper = await Shopkeeper.create({
        name,
        email,
        googleId,
        password: randomPassword,
        role: 'shopkeeper',
        isActive: true,
      });
    } else if (!shopkeeper.googleId) {
      shopkeeper.googleId = googleId;
      await shopkeeper.save();
    }

    if (!shopkeeper.isActive) {
      return res.status(403).json({ success: false, message: 'Admin account deactivated' });
    }

    const authToken = generateAdminToken(shopkeeper._id);

    res.json({
      success: true,
      token: authToken,
      shopkeeper: {
        _id: shopkeeper._id,
        name: shopkeeper.name,
        email: shopkeeper.email,
        role: shopkeeper.role,
      },
    });
  } catch (error) {
    console.error('Google Auth Error:', error.message);
    res.status(401).json({ success: false, message: 'Google Authentication Failed' });
  }
});

// @desc  Get admin profile
// @route GET /api/admin/auth/me
// @access Private (Admin)
const getAdminMe = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    shopkeeper: {
      _id: req.shopkeeper._id,
      name: req.shopkeeper.name,
      email: req.shopkeeper.email,
      role: req.shopkeeper.role,
      createdAt: req.shopkeeper.createdAt,
    },
  });
});

// @desc  Create initial admin (only works when zero shopkeepers exist)
// @route POST /api/admin/auth/setup
// @access One-time setup
const setupAdmin = asyncHandler(async (req, res) => {
  const count = await Shopkeeper.countDocuments();
  if (count > 0) {
    return res.status(403).json({ success: false, message: 'Admin already exists' });
  }

  const { name, email, password } = req.body;
  if (!name || !email || !password || password.length < 6) {
    return res.status(400).json({
      success: false,
      message: 'Name, email, and a password of at least 6 characters are required',
    });
  }

  const shopkeeper = await Shopkeeper.create({ name, email, password, role: 'admin' });
  const token = generateAdminToken(shopkeeper._id);

  res.status(201).json({
    success: true,
    message: 'Admin created successfully',
    token,
    shopkeeper: { _id: shopkeeper._id, name: shopkeeper.name, email: shopkeeper.email, role: shopkeeper.role },
  });
});

module.exports = { adminLogin, adminRegister, adminGoogleLogin, getAdminMe, setupAdmin };
