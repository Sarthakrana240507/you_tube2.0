import fs from "node:fs";
import nodemailer from "nodemailer";
import { getConfig } from "../config/env.js";
import { logger } from "../utils/logger.js";

let transporter;

/** In development, messages are printed when no mail account is configured. */
export const canDeliverMail = () => {
  const { email, isProduction } = getConfig();
  return Boolean(email) || !isProduction;
};

export const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Returns { sent, reason }. Never throws: mail must not break the request that triggered it. */
export async function sendMail({ fromName = "YourTube", to, subject, html, attachments }) {
  const { email, isProduction, mailOutbox } = getConfig();

  if (!email) {
    if (isProduction) return { sent: false, reason: "E-mail is not configured" };
    if (mailOutbox) fs.appendFileSync(mailOutbox, `${JSON.stringify({ to, subject, html })}\n`);
    else console.log(`\n--- E-mail not configured; message for ${to}: ${subject}\n${html}\n---\n`);
    return { sent: true, preview: true };
  }

  transporter ??= nodemailer.createTransport({
    service: "gmail",
    auth: email,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 10000,
  });

  try {
    await transporter.sendMail({ from: `"${fromName}" <${email.user}>`, to, subject, html, attachments });
    return { sent: true };
  } catch (error) {
    logger.error("E-mail delivery failed", { error: error.message });
    // So that sign-up and password reset still work on a developer's machine.
    if (!isProduction) console.log(`\n--- Undelivered message for ${to}: ${subject}\n${html}\n---\n`);
    return { sent: false, reason: "E-mail delivery failed" };
  }
}
