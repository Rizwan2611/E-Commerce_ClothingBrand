const { admin } = require('../config/firebase');
const Customer = require('../models/Customer');
const asyncHandler = require('express-async-handler');

const firebaseAuth = asyncHandler(async (req, res, next) => {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({ success: false, message: 'Not authorized, no token' });
  }

  if (!admin.apps.length) {
    return res.status(503).json({ success: false, message: 'Authentication service is unavailable' });
  }

  try {
    const decodedToken = await admin.auth().verifyIdToken(token);
    if (!decodedToken.email) {
      return res.status(401).json({ success: false, message: 'Not authorized, email missing from token' });
    }

    // Find or create customer in our DB based on Firebase UID
    let customer = await Customer.findOne({ firebaseUid: decodedToken.uid });

    if (!customer) {
      // Check if user exists with the same email but no Firebase UID
      customer = await Customer.findOne({ email: decodedToken.email.toLowerCase() });

      if (customer) {
        customer.firebaseUid = decodedToken.uid;
        await customer.save();
      } else {
        customer = await Customer.create({
          firebaseUid: decodedToken.uid,
          name: decodedToken.name || decodedToken.email.split('@')[0],
          email: decodedToken.email,
          isActive: true,
        });
      }
    }

    if (!customer.isActive) {
      return res.status(403).json({ success: false, message: 'Account is deactivated' });
    }

    req.customer = customer;
    next();
  } catch (error) {
    console.error('❌ Firebase Auth Verification Failed:', error.message);
    const message =
      process.env.NODE_ENV === 'production'
        ? 'Not authorized, token failed'
        : `Not authorized, token failed: ${error.message}`;
    res.status(401).json({ success: false, message });
  }
});

module.exports = { firebaseAuth };
