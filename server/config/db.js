const mongoose = require('mongoose');

const connectDB = async () => {
  const primaryUri = process.env.MONGO_URI;
  const localUri = 'mongodb://127.0.0.1:27017/mens_clothing_store';

  if (!primaryUri) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('MONGO_URI environment variable is required in production');
    }
  }

  try {
    const conn = await mongoose.connect(primaryUri || localUri);
    console.log(`🍃 MongoDB Connected: ${conn.connection.host}`);
    return conn;
  } catch (error) {
    if (process.env.NODE_ENV === 'production') {
      console.error(`❌ MongoDB connection error: ${error.message}`);
      throw error;
    }

    console.warn(`⚠️ Primary MongoDB connection failed (${error.message}). Trying local fallback...`);
    try {
      const conn = await mongoose.connect(localUri);
      console.log(`🍃 Local MongoDB Connected: ${conn.connection.host}`);
      return conn;
    } catch (fallbackError) {
      console.error(`❌ Fallback MongoDB connection error: ${fallbackError.message}`);
      throw fallbackError;
    }
  }
};

module.exports = connectDB;
