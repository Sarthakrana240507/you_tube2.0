import { Router } from "express";
import { z } from "zod";
import * as auth from "../controllers/auth.js";
import { requireAuth, requireKnownOrigin } from "../middleware/auth.js";
import { limiter } from "../middleware/rateLimit.js";
import { validate, objectId } from "../middleware/validate.js";
import { asyncHandler as h } from "../utils/http.js";

export const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const newPassword = z
  .string()
  .min(8, "Use at least 8 characters")
  .refine((v) => Buffer.byteLength(v) <= 72, "Password is too long")
  .refine((v) => /\p{L}/u.test(v) && /\d/.test(v), "Include at least one letter and one number");

const token = z.string().min(20).max(200);

export function createAuthRouter(config, { verifyGoogleToken }) {
  const r = Router();
  const attempts = limiter(config.authRateLimit);
  const mail = limiter(Math.ceil(config.authRateLimit / 2));
  const body = (shape) => validate({ body: z.object(shape) });

  // Every route that sets or reads the cookie only accepts our own website.
  r.use(requireKnownOrigin(config.corsOrigins));

  r.post("/register", attempts, body({ name: z.string().trim().min(1, "Required").max(100), email, password: newPassword }), h(auth.register));
  r.post("/login", attempts, body({ email, password: z.string().min(1).max(200) }), h(auth.login));
  r.post("/google", limiter(config.authRateLimit * 3), body({ idToken: z.string().min(20).max(5000) }), h(auth.google(verifyGoogleToken)));
  r.post("/otp/verify", attempts, body({ challenge: objectId, code: z.string().regex(/^\d{6}$/, "Enter the 6 digit code") }), h(auth.verifyOtp));
  r.post("/verify-email", attempts, body({ token }), h(auth.verifyEmail));
  r.post("/resend-verification", mail, body({ email }), h(auth.resendVerification));
  r.post("/forgot-password", mail, body({ email }), h(auth.forgotPassword));
  r.post("/reset-password", attempts, body({ token, password: newPassword }), h(auth.resetPassword));
  r.post("/refresh", h(auth.refresh));
  r.post("/logout", h(auth.logout));

  r.get("/account", requireAuth, h(auth.account));
  r.post("/change-password", requireAuth, attempts, body({ currentPassword: z.string().max(200).optional(), password: newPassword }), h(auth.changePassword));
  r.post("/logout-all", requireAuth, h(auth.logoutEverywhere));
  r.delete("/sessions/:id", requireAuth, validate({ params: z.object({ id: objectId }) }), h(auth.revokeSession));

  return r;
}
