import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { ApiError } from "../utils/http.js";

/** Limits attempts per address, and per e-mail when one is given. */
export const limiter = (limit, windowMs = 15 * 60 * 1000) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${String(req.body?.email || "").toLowerCase().slice(0, 254)}`,
    handler: (req, res, next) => next(new ApiError(429, "Too many attempts. Please wait a few minutes and try again.")),
  });
