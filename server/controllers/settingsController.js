const Settings = require('../models/Settings');
const { isAwsConfigured, deleteUploadedFile } = require('../config/s3');
const asyncHandler = require('express-async-handler');

const getSettingsDocument = async () => {
  let settings = await Settings.findOne();
  if (!settings) {
    settings = await Settings.create({});
  }
  return settings;
};

const getShopSettings = asyncHandler(async (req, res) => {
  const settings = await getSettingsDocument();
  res.json({ success: true, settings });
});

const updateShopSettings = asyncHandler(async (req, res) => {
  const { shopName, address, phone, email, lat, lng, instagram } = req.body;
  const settings = await getSettingsDocument();

  if (shopName !== undefined) settings.shopName = shopName;
  if (address !== undefined) settings.address = address;
  if (phone !== undefined) settings.phone = phone;
  if (email !== undefined) settings.email = email;
  if (lat !== undefined) settings.lat = Number.isNaN(parseFloat(lat)) ? 0 : parseFloat(lat);
  if (lng !== undefined) settings.lng = Number.isNaN(parseFloat(lng)) ? 0 : parseFloat(lng);
  if (instagram !== undefined) settings.instagram = instagram;

  await settings.save();
  res.json({ success: true, settings });
});

// POST /api/admin/gallery — upload one image to the gallery
const addGalleryImage = asyncHandler(async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, message: 'No image uploaded' });

  const baseUrl = (process.env.BACKEND_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
  const imageUrl = isAwsConfigured
    ? req.file.location
    : `${baseUrl}/uploads/${req.file.filename}`;

  const key = req.file.key || req.file.filename;
  const text = req.body.text || '';

  const settings = await getSettingsDocument();
  settings.galleryImages.push({ image: imageUrl, key, text });
  await settings.save();

  res.json({ success: true, galleryImages: settings.galleryImages });
});

// DELETE /api/admin/gallery/:id — remove one gallery item by subdoc _id
const removeGalleryImage = asyncHandler(async (req, res) => {
  const settings = await getSettingsDocument();
  const target = settings.galleryImages.find((img) => img._id.toString() === req.params.id);

  if (target?.key) {
    await deleteUploadedFile(target.key).catch((err) =>
      console.error('Failed to remove gallery file:', err.message)
    );
  }

  settings.galleryImages = settings.galleryImages.filter(
    (img) => img._id.toString() !== req.params.id
  );
  await settings.save();
  res.json({ success: true, galleryImages: settings.galleryImages });
});

module.exports = { getShopSettings, updateShopSettings, addGalleryImage, removeGalleryImage };
