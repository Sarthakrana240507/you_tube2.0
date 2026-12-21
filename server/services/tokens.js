import { createHash, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { getConfig } from "../config/env.js";

export const ACCESS_TTL_SECONDS = 15 * 60;

export const randomToken = () => randomBytes(32).toString("base64url");
export const sha256 = (value) => createHash("sha256").update(value).digest("hex");

export const signAccessToken = (userId, sessionId) =>
  jwt.sign({ sid: String(sessionId) }, getConfig().jwtSecret, {
    subject: String(userId),
    expiresIn: ACCESS_TTL_SECONDS,
    algorithm: "HS256",
  });

export const readAccessToken = (token) =>
  jwt.verify(token, getConfig().jwtSecret, { algorithms: ["HS256"] });
