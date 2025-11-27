import nodemailer from 'nodemailer';
import admin from 'firebase-admin';

// Initialize Firebase Admin (runs once per Vercel runtime)
if (!admin.apps.length) {
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT;

  if (!serviceAccountJson) {
    console.warn('FIREBASE_SERVICE_ACCOUNT env var is not set. Firestore writes will fail.');
  } else {
    try {
      const serviceAccount = JSON.parse(serviceAccountJson);
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
      });
    } catch (e) {
      console.error('Failed to parse FIREBASE_SERVICE_ACCOUNT:', e);
    }
  }
}

const firestore = admin.apps.length ? admin.firestore() : null;

// Generate 6-digit OTP
const generateOTP = () => {
  return (100000 + Math.floor(Math.random() * 900000)).toString();
};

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

  const { email } = req.body || {};

  if (!email) {
    return res
      .status(400)
      .json({ success: false, error: 'email is required' });
  }

  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_PASS;

  if (!user || !pass) {
    return res.status(500).json({
      success: false,
      error: 'Email credentials not configured on server',
    });
  }

  try {
    if (!firestore) {
      return res.status(500).json({
        success: false,
        error: 'Firestore not initialized on server',
      });
    }

    // Generate and store OTP in Firestore
    const otp = generateOTP();
    const now = new Date();
    const expiry = new Date(now.getTime() + 5 * 60 * 1000); // 5 minutes

    await firestore.collection('otps').doc(email).set({
      otp,
      expiry: expiry.toISOString(),
      created_at: now.toISOString(),
    });

    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user,
        pass,
      },
    });

    await transporter.sendMail({
      from: `"Belle Noor" <${user}>`,
      to: email,
      subject: 'Your OTP for Login - Belle Noor',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2 style="text-align: center;">Belle Noor</h2>
          <p>Hello,</p>
          <p>Your One-Time Password (OTP) for login is:</p>
          <div style="font-size: 28px; font-weight: bold; letter-spacing: 6px; text-align: center; margin: 20px 0;">
            ${otp}
          </div>
          <p>This code is valid for 5 minutes. Do not share it with anyone.</p>
          <p>If you did not request this, you can safely ignore this email.</p>
        </div>
      `,
    });

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('Error sending OTP email via Vercel function:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to send OTP email',
    });
  }
}


