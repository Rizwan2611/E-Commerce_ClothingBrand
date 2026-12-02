const { S3Client, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const multer = require('multer');
const multerS3 = require('multer-s3');
const path = require('path');
const fs = require('fs');

const isPlaceholder = (val) => !val || val.includes('your') || val.includes('dummy');

const isAwsConfigured =
  !isPlaceholder(process.env.AWS_ACCESS_KEY_ID) &&
  !isPlaceholder(process.env.AWS_SECRET_ACCESS_KEY) &&
  !isPlaceholder(process.env.AWS_REGION) &&
  !isPlaceholder(process.env.AWS_S3_BUCKET_NAME);

let s3Client = null;
let storage;
const uploadDir = path.join(__dirname, '..', 'uploads');

if (isAwsConfigured) {
  s3Client = new S3Client({
    region: process.env.AWS_REGION,
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
  });

  const s3Config = {
    s3: s3Client,
    bucket: process.env.AWS_S3_BUCKET_NAME,
    contentType: multerS3.AUTO_CONTENT_TYPE,
    metadata: (req, file, cb) => {
      cb(null, { fieldName: file.fieldname });
    },
    key: (req, file, cb) => {
      const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
      cb(null, `products/${uniqueSuffix}${path.extname(file.originalname)}`);
    },
  };

  // Only set ACL when explicitly configured (modern S3 buckets disable ACLs by default)
  if (process.env.AWS_S3_ACL) {
    s3Config.acl = process.env.AWS_S3_ACL;
  }

  storage = multerS3(s3Config);
} else {
  if (process.env.NODE_ENV === 'production') {
    console.warn('⚠️ AWS S3 is not configured in production; local disk uploads are ephemeral.');
  } else {
    console.log('⚠️ AWS S3 not fully configured. Falling back to local storage.');
  }

  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }

  storage = multer.diskStorage({
    destination: (req, file, cb) => {
      cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
      const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
      cb(null, `products-${uniqueSuffix}${path.extname(file.originalname)}`);
    },
  });
}

const fileFilter = (req, file, cb) => {
  const allowedTypes = /jpeg|jpg|png|gif|webp/;
  const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
  const mimetype = allowedTypes.test(file.mimetype);
  if (extname && mimetype) {
    return cb(null, true);
  }
  cb(new Error('Only image files are allowed'));
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
});

/**
 * Deletes an uploaded image from S3 or local disk storage.
 */
const deleteUploadedFile = async (key) => {
  if (!key) return;
  if (s3Client) {
    await s3Client.send(
      new DeleteObjectCommand({
        Bucket: process.env.AWS_S3_BUCKET_NAME,
        Key: key,
      })
    );
    return;
  }
  const safeName = path.basename(key);
  const filePath = path.join(uploadDir, safeName);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
};

module.exports = { s3Client, upload, isAwsConfigured, deleteUploadedFile };
