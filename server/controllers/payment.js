import { createHmac, timingSafeEqual } from "node:crypto";
import Razorpay from "razorpay";
import { getConfig } from "../config/env.js";
import { ApiError, ok } from "../utils/http.js";
import { generateInvoicePDF } from "../services/invoice.js";
import { escapeHtml, sendMail } from "../services/mailer.js";
import { logger } from "../utils/logger.js";

export const PLANS = { 10: "Bronze", 50: "Silver", 100: "Gold" };

const client = () => {
  const { razorpay } = getConfig();
  return new Razorpay({ key_id: razorpay.keyId, key_secret: razorpay.keySecret });
};

export const paymentConfig = (req, res) => {
  const { razorpay, allowTestPayments } = getConfig();
  return ok(res, { razorpayConfigured: Boolean(razorpay), testPaymentsAllowed: allowTestPayments });
};

export const createOrder = async (req, res) => {
  if (!getConfig().razorpay) throw new ApiError(503, "Payments are not configured");
  try {
    const order = await client().orders.create({
      amount: req.valid.body.amount * 100, // paise
      currency: "INR",
      receipt: `rcpt_${Date.now()}`,
    });
    return ok(res, order);
  } catch (error) {
    logger.error("Razorpay order failed", { error: error?.error?.description || error.message });
    throw new ApiError(502, "Could not create the payment order");
  }
};

async function assertPaid({ amount, paymentId, orderId, signature }) {
  const { razorpay, allowTestPayments } = getConfig();
  if (paymentId.startsWith("mock_")) {
    if (!allowTestPayments) throw new ApiError(403, "Test payments are disabled");
    return;
  }
  if (!razorpay) throw new ApiError(503, "Payments are not configured");
  if (!orderId || !signature) throw new ApiError(400, "Missing payment verification data");

  const expected = Buffer.from(createHmac("sha256", razorpay.keySecret).update(`${orderId}|${paymentId}`).digest("hex"));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    throw new ApiError(400, "Invalid payment signature");
  }
  // The signature does not cover the price, so compare it with the order itself.
  const order = await client().orders.fetch(orderId);
  if (order.amount !== amount * 100) throw new ApiError(400, "Payment amount does not match the plan");
}

export const upgradePlan = async (req, res) => {
  const { amount, paymentId } = req.valid.body;
  const user = req.user;

  await assertPaid(req.valid.body);

  user.plan = PLANS[amount];
  user.isPremium = true;
  await user.save();

  let mail = { sent: false, reason: "Invoice could not be generated" };
  try {
    const pdf = await generateInvoicePDF({ user, plan: user.plan, amount, paymentId });
    mail = await sendMail({
      fromName: "YourTube Billing",
      to: user.email,
      subject: `Invoice: YourTube ${user.plan} Upgrade`,
      html: `<h2>YourTube Invoice</h2><p>Thank you, ${escapeHtml(user.name)}. Your plan is now <b>${user.plan}</b>.</p><p>Total paid: ₹${amount}</p>`,
      attachments: [{ filename: `Invoice_${user.plan}.pdf`, content: pdf }],
    });
  } catch (error) {
    logger.error("Invoice generation failed", { error: error.message });
  }

  return ok(res, {
    plan: user.plan,
    isPremium: user.isPremium,
    emailSent: mail.sent,
    emailMessage: mail.sent ? "Sent" : mail.reason,
  });
};
