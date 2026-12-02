const admin = require('firebase-admin');
const path = require('path');
const fs = require('fs');

const initializeFirebase = () => {
  if (admin.apps.length > 0) return;

  try {
    let serviceAccount;

    // First try environment variables
    if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_PRIVATE_KEY && process.env.FIREBASE_CLIENT_EMAIL) {
      serviceAccount = {
        projectId: process.env.FIREBASE_PROJECT_ID,
        privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n').replace(/"/g, ''),
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      };
    }

    // Fallback: Check for service account JSON file in workspace root or server directory
    if (!serviceAccount || !serviceAccount.privateKey?.includes('BEGIN PRIVATE KEY')) {
      const jsonRoot = path.join(__dirname, '../../thebrand-c639e-firebase-adminsdk-fbsvc-ae4f96671b.json');
      const jsonServer = path.join(__dirname, '../thebrand-c639e-firebase-adminsdk-fbsvc-ae4f96671b.json');
      
      if (fs.existsSync(jsonRoot)) {
        serviceAccount = require(jsonRoot);
        console.log('💎 Loaded Firebase Admin from root service account JSON file');
      } else if (fs.existsSync(jsonServer)) {
        serviceAccount = require(jsonServer);
        console.log('💎 Loaded Firebase Admin from server service account JSON file');
      }
    }

    if (serviceAccount) {
      const projectId = serviceAccount.projectId || serviceAccount.project_id;
      const clientEmail = serviceAccount.clientEmail || serviceAccount.client_email;
      console.log('💎 Firebase Credentials Active:');
      console.log(`   - Project: ${projectId}`);
      console.log(`   - Email: ${clientEmail}`);
      
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
      });
      console.log('🔥 Firebase Admin Initialized Successfully');
    } else {
      console.warn('⚠️ Firebase Admin credentials missing in .env and JSON files');
    }
  } catch (error) {
    console.error('❌ Firebase Admin Initialization Error:', error);
  }
};

module.exports = { admin, initializeFirebase };
