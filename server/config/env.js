import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

export const serverRoot = fileURLToPath(new URL("..", import.meta.url));

// Tests provide their own environment and must never pick up real credentials.
if (process.env.NODE_ENV !== "test") {
  dotenv.config({ path: path.join(serverRoot, ".env"), quiet: true });
}

const optional = z.string().trim().optional().transform((v) => v || undefined);

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().min(0).max(65535).default(5050),
  DB_URL: z
    .string({ error: "DB_URL is required" })
    .regex(/^mongodb(\+srv)?:\/\//, "DB_URL must start with mongodb:// or mongodb+srv://"),
  CORS_ORIGINS: optional,
  TRUST_PROXY: z.coerce.number().int().min(0).optional(),
  EMAIL_USER: optional,
  EMAIL_PASS: optional,
  RAZORPAY_KEY_ID: optional,
  RAZORPAY_KEY_SECRET: optional,
  ALLOW_TEST_PAYMENTS: z.enum(["true", "false"]).default("false"),
  UPLOAD_DIR: optional,
  MEDIA_DIR: optional,
  FFMPEG_PATH: optional,
  FFPROBE_PATH: optional,
  CLOUDINARY_URL: optional,
  MAX_UPLOAD_MB: z.coerce.number().positive().default(100),
  JWT_SECRET: optional,
  APP_URL: optional,
  FIREBASE_PROJECT_ID: optional,
  REQUIRE_LOGIN_OTP: z.enum(["true", "false"]).default("false"),
  AUTH_RATE_LIMIT: z.coerce.number().int().positive().default(10),
  MAIL_OUTBOX: optional,
});

const isPlaceholder = (value) => !value || /yourtest|your_|placeholder/i.test(value);

export function loadConfig(source) {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${problems.join("\n")}`);
  }
  const env = parsed.data;
  const isProduction = env.NODE_ENV === "production";

  if (isProduction && !env.CORS_ORIGINS) {
    throw new Error("Invalid environment configuration:\n  - CORS_ORIGINS is required in production");
  }

  if (env.JWT_SECRET && env.JWT_SECRET.length < 32) {
    throw new Error("Invalid environment configuration:\n  - JWT_SECRET must be at least 32 characters");
  }
  if (isProduction && !env.JWT_SECRET) {
    throw new Error("Invalid environment configuration:\n  - JWT_SECRET is required in production");
  }

  const cloud = /^cloudinary:\/\/([^:]+):([^@]+)@([\w-]+)$/.exec(env.CLOUDINARY_URL || "");
  if (env.CLOUDINARY_URL && !cloud) {
    throw new Error("Invalid environment configuration:\n  - CLOUDINARY_URL must look like cloudinary://key:secret@cloud-name");
  }

  const corsOrigins = (env.CORS_ORIGINS || "http://localhost:3000,http://127.0.0.1:3000")
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter(Boolean);

  return {
    // Without a configured secret, development gets a new one on every start.
    jwtSecret: env.JWT_SECRET || randomBytes(48).toString("hex"),
    hasStableJwtSecret: Boolean(env.JWT_SECRET),
    // Used for links in e-mails.
    appUrl: (env.APP_URL || corsOrigins[0]).replace(/\/$/, ""),
    firebaseProjectId: env.FIREBASE_PROJECT_ID || "yourtube-f5eb8",
    requireLoginOtp: env.REQUIRE_LOGIN_OTP === "true",
    authRateLimit: env.AUTH_RATE_LIMIT,
    mailOutbox: isProduction ? undefined : env.MAIL_OUTBOX,
    corsOrigins,
    nodeEnv: env.NODE_ENV,
    isProduction,
    port: env.PORT,
    dbUrl: env.DB_URL,
    trustProxy: env.TRUST_PROXY ?? (isProduction ? 1 : 0),
    email: env.EMAIL_USER && env.EMAIL_PASS ? { user: env.EMAIL_USER, pass: env.EMAIL_PASS } : null,
    razorpay:
      !isPlaceholder(env.RAZORPAY_KEY_ID) && !isPlaceholder(env.RAZORPAY_KEY_SECRET)
        ? { keyId: env.RAZORPAY_KEY_ID, keySecret: env.RAZORPAY_KEY_SECRET }
        : null,
    // Never available in production, whatever the variable says.
    allowTestPayments: !isProduction && env.ALLOW_TEST_PAYMENTS === "true",
    uploadDir: path.resolve(serverRoot, env.UPLOAD_DIR || "uploads"),
    maxUploadBytes: Math.floor(env.MAX_UPLOAD_MB * 1024 * 1024),
    // Uploaded videos and what is made from them. Served only through signed addresses.
    mediaDir: path.resolve(serverRoot, env.MEDIA_DIR || `${env.UPLOAD_DIR || "uploads"}-media`),
    ffmpegPath: env.FFMPEG_PATH || "ffmpeg",
    ffprobePath: env.FFPROBE_PATH || "ffprobe",
    // With this set, new videos are stored and converted by Cloudinary instead of on this disk.
    cloudinary: cloud ? { apiKey: cloud[1], apiSecret: cloud[2], cloudName: cloud[3] } : null,
  };
}

let cached;
export function getConfig() {
  cached ??= loadConfig(process.env);
  return cached;
}
