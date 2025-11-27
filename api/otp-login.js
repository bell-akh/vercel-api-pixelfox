import admin from 'firebase-admin';

// Reuse the same Firebase Admin app as send-otp (initialized on first import)
if (!admin.apps.length) {
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT;

  if (!serviceAccountJson) {
    console.warn('FIREBASE_SERVICE_ACCOUNT env var is not set. Firestore/Auth will fail.');
  } else {
    try {
      const serviceAccount = JSON.parse(serviceAccountJson);
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
      });
    } catch (e) {
      console.error('Failed to parse FIREBASE_SERVICE_ACCOUNT in otp-login:', e);
    }
  }
}

const firestore = admin.apps.length ? admin.firestore() : null;
const auth = admin.apps.length ? admin.auth() : null;

export default async function handler(req, res) {
  // Basic CORS handling
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  if (!firestore || !auth) {
    return res.status(500).json({
      success: false,
      error: 'Firebase Admin not initialized on server',
    });
  }

  const { email, otp } = req.body || {};

  if (!email || !otp) {
    return res
      .status(400)
      .json({ success: false, error: 'email and otp are required' });
  }

  try {
    // Verify OTP from Firestore
    const otpDocRef = firestore.collection('otps').doc(email);
    const snapshot = await otpDocRef.get();

    if (!snapshot.exists) {
      return res
        .status(400)
        .json({ success: false, error: 'OTP not found. Please request a new OTP.' });
    }

    const data = snapshot.data() || {};
    const storedOTP = data.otp || '';
    const expiryStr = data.expiry || '';

    const expiry = new Date(expiryStr);
    if (isNaN(expiry.getTime()) || expiry < new Date()) {
      await otpDocRef.delete();
      return res
        .status(400)
        .json({ success: false, error: 'OTP expired. Please request a new OTP.' });
    }

    if (storedOTP !== otp) {
      return res
        .status(400)
        .json({ success: false, error: 'Invalid OTP. Please try again.' });
    }

    // OTP is valid - delete it
    await otpDocRef.delete();

    // Find or create user by email
    let userRecord;
    try {
      userRecord = await auth.getUserByEmail(email);
    } catch (e) {
      if (e.code === 'auth/user-not-found') {
        // Create a new user (passwordless; password not needed for custom tokens)
        userRecord = await auth.createUser({ email });
      } else {
        console.error('Error fetching user by email:', e);
        return res.status(500).json({
          success: false,
          error: 'Failed to fetch or create user',
        });
      }
    }

    // Create a custom token for this user
    const customToken = await auth.createCustomToken(userRecord.uid);

    return res.status(200).json({
      success: true,
      token: customToken,
    });
  } catch (error) {
    console.error('Error in otp-login handler:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to login with OTP',
    });
  }
}


