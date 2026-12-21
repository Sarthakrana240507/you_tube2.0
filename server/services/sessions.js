import mongoose from "mongoose";
import Session from "../models/Session.js";
import users from "../models/Auth.js";
import { getConfig } from "../config/env.js";
import { ApiError } from "../utils/http.js";
import { randomToken, readAccessToken, sha256, signAccessToken } from "./tokens.js";

export const REFRESH_COOKIE = "yt_refresh";
const LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
// Two tabs can refresh at the same moment; the loser still holds the previous token.
const ROTATION_GRACE_MS = 30 * 1000;

const cookieOptions = () => ({
  httpOnly: true,
  secure: getConfig().isProduction,
  sameSite: "lax",
  path: "/api/auth",
});

const setCookie = (res, sessionId, secret) =>
  res.cookie(REFRESH_COOKIE, `${sessionId}.${secret}`, { ...cookieOptions(), maxAge: LIFETIME_MS });

export const clearCookie = (res) => res.clearCookie(REFRESH_COOKIE, cookieOptions());

export function readCookie(req) {
  const found = (req.headers.cookie || "").split(";").map((c) => c.trim()).find((c) => c.startsWith(`${REFRESH_COOKIE}=`));
  if (!found) return null;
  const [sessionId, secret] = decodeURIComponent(found.slice(REFRESH_COOKIE.length + 1)).split(".");
  return mongoose.isValidObjectId(sessionId) && secret ? { sessionId, secret } : null;
}

export async function startSession(req, res, user) {
  const secret = randomToken();
  const session = await Session.create({
    user: user._id,
    tokenHash: sha256(secret),
    userAgent: String(req.headers["user-agent"] || "").slice(0, 300),
    expiresAt: new Date(Date.now() + LIFETIME_MS),
  });
  setCookie(res, session.id, secret);
  return signAccessToken(user._id, session._id);
}

/** Exchanges the refresh cookie for a new access token and a new cookie. */
export async function refreshSession(req, res) {
  const cookie = readCookie(req);
  const session = cookie && (await Session.findById(cookie.sessionId));
  const expired = () => {
    clearCookie(res);
    return new ApiError(401, "Your session has ended. Please sign in again.", "SESSION_EXPIRED");
  };
  if (!session || session.expiresAt < new Date()) throw expired();

  const user = await users.findById(session.user).select("+passwordHash");
  if (!user || user.status !== "active") {
    await session.deleteOne();
    throw expired();
  }

  const hash = sha256(cookie.secret);
  if (hash === session.tokenHash) {
    const secret = randomToken();
    // Conditional update: only one concurrent request can rotate a given token.
    const rotated = await Session.updateOne(
      { _id: session._id, tokenHash: hash },
      { tokenHash: sha256(secret), previousHash: hash, rotatedAt: new Date(), lastUsedAt: new Date(), expiresAt: new Date(Date.now() + LIFETIME_MS) }
    );
    if (rotated.modifiedCount) setCookie(res, session.id, secret);
  } else if (hash !== session.previousHash || Date.now() - session.rotatedAt > ROTATION_GRACE_MS) {
    // An old token came back: it may have been stolen, so end the session.
    await session.deleteOne();
    throw expired();
  }

  return { user, accessToken: signAccessToken(user._id, session._id) };
}

export const endSessions = (userId, { except } = {}) =>
  Session.deleteMany({ user: userId, ...(except ? { _id: { $ne: except } } : {}) });

/** Verifies an access token and that its session and account are still valid. */
export async function authenticate(token) {
  let claims;
  try {
    claims = readAccessToken(token);
  } catch (error) {
    throw error.name === "TokenExpiredError"
      ? new ApiError(401, "Your access token has expired", "TOKEN_EXPIRED")
      : new ApiError(401, "Please sign in");
  }
  const [live, user] = await Promise.all([
    Session.exists({ _id: claims.sid, user: claims.sub }),
    users.findById(claims.sub),
  ]);
  if (!live || !user) throw new ApiError(401, "Your session has ended. Please sign in again.", "SESSION_EXPIRED");
  if (user.status !== "active") throw new ApiError(403, "This account is suspended", "ACCOUNT_SUSPENDED");
  return { user, sessionId: claims.sid };
}
