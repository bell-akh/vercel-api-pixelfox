import nodemailer from 'nodemailer';

export default async function handler(req, res) {
  // CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const { order, orderId } = req.body || {};

  if (!order || !orderId) {
    return res.status(400).json({
      success: false,
      error: 'order and orderId are required',
    });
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
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user,
        pass,
      },
    });

    const shortId = orderId.substring(0, 8);
    const total = order.total_amount || 0;

    const productsHtml = (order.products || [])
      .map(
        (p) => `
        <tr>
          <td style="padding:8px;border-bottom:1px solid #eee;">${p.name}</td>
          <td style="padding:8px;border-bottom:1px solid #eee;text-align:center;">${
            p.size || '-'
          }</td>
          <td style="padding:8px;border-bottom:1px solid #eee;text-align:center;">${
            p.quantity
          }</td>
          <td style="padding:8px;border-bottom:1px solid #eee;text-align:right;">₹${
            p.price
          }</td>
        </tr>
      `
      )
      .join('');

    const userHtml = `
      <div style="font-family:Arial, sans-serif; max-width:600px; margin:0 auto;">
        <h2 style="text-align:center;">SparkOneRobotics - Order Confirmation</h2>
        <p>Hi ${order.user_name || ''},</p>
        <p>Thank you for your order. Your order ID is <strong>#${shortId}</strong>.</p>
        <h3>Order Details</h3>
        <table style="width:100%;border-collapse:collapse;">
          <thead>
            <tr>
              <th style="text-align:left;padding:8px;border-bottom:1px solid #ccc;">Product</th>
              <th style="text-align:center;padding:8px;border-bottom:1px solid #ccc;">Size</th>
              <th style="text-align:center;padding:8px;border-bottom:1px solid #ccc;">Qty</th>
              <th style="text-align:right;padding:8px;border-bottom:1px solid #ccc;">Price</th>
            </tr>
          </thead>
          <tbody>
            ${productsHtml}
          </tbody>
        </table>
        <p style="text-align:right;margin-top:16px;">
          <strong>Total: ₹${total}</strong>
        </p>
        <p style="margin-top:24px;">We will notify you when your order is shipped.</p>
        <p style="margin-top:24px;font-size:12px;color:#777;">SparkOneRobotics</p>
      </div>
    `;

    const adminHtml = `
      <div style="font-family:Arial, sans-serif; max-width:600px; margin:0 auto;">
        <h2 style="text-align:center;">New Order Received - #${shortId}</h2>
        <p><strong>Name:</strong> ${order.user_name || ''}</p>
        <p><strong>Email:</strong> ${order.user_email || ''}</p>
        <p><strong>Phone:</strong> ${order.user_phone || ''}</p>
        <p><strong>Payment Method:</strong> ${order.payment_method}</p>
        <p><strong>Total:</strong> ₹${total}</p>
        <h3>Products</h3>
        <table style="width:100%;border-collapse:collapse;">
          <thead>
            <tr>
              <th style="text-align:left;padding:8px;border-bottom:1px solid #ccc;">Product</th>
              <th style="text-align:center;padding:8px;border-bottom:1px solid #ccc;">Size</th>
              <th style="text-align:center;padding:8px;border-bottom:1px solid #ccc;">Qty</th>
              <th style="text-align:right;padding:8px;border-bottom:1px solid #ccc;">Price</th>
            </tr>
          </thead>
          <tbody>
            ${productsHtml}
          </tbody>
        </table>
      </div>
    `;

    // Email to customer (only if email present)
    if (order.user_email) {
      await transporter.sendMail({
        from: `"SparkOneRobotics" <${user}>`,
        to: order.user_email,
        subject: `Order Confirmation - #${shortId}`,
        html: userHtml,
      });
    }

    // Email to admin
    await transporter.sendMail({
      from: `"SparkOneRobotics" <${user}>`,
      to: 'info@belle-noor.com',
      subject: `New Order - #${shortId}`,
      html: adminHtml,
    });

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error('Error sending order emails:', error);
    
    // Provide more specific error message for authentication issues
    if (error.code === 'EAUTH' || error.responseCode === 535) {
      return res.status(500).json({
        success: false,
        error: 'Email authentication failed. Please check EMAIL_USER and EMAIL_PASS environment variables in Vercel. If 2FA is enabled on your Gmail account, use an App Password instead of your regular password.',
        details: error.message,
      });
    }
    
    return res.status(500).json({
      success: false,
      error: 'Failed to send order emails',
      details: error.message,
    });
  }
}


