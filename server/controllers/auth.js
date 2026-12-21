import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import users from "../models/Auth.js";
import AuthToken from "../models/AuthToken.js";
import Session from "../models/Session.js";
import { getConfig } from "../config/env.js";
import { canDeliverMail, escapeHtml, sendMail } from "../services/mailer.js";
import { clearCookie, endSessions, readCookie, refreshSession, startSession } from "../services/sessions.js";
import { randomToken, sha256 } from "../services/tokens.js";
import { toAccount, uniqueUsername } from "../services/users.js";
import { ApiError, ok } from "../utils/http.js";

const HASH_ROUNDS = 12;
const MINUTE = 60 * 1000;
// Compared against when no account exists, so both cases take the same time.
const DUMMY_HASH = bcrypt.hashSync("no-such-account", HASH_ROUNDS);

export const hashPassword = (password) => bcrypt.hash(password, HASH_ROUNDS);

async function issueToken(user, type, minutes, secret = randomToken()) {
  await AuthToken.deleteMany({ user: user._id, type });
  const row = await AuthToken.create({
    user: user._id,
    type,
    hash: sha256(secret),
    expiresAt: new Date(Date.now() + minutes * MINUTE),
  });
  return { id: row.id, secret };
}

/** Uses up a link token, or fails. */
async function consumeToken(type, secret) {
  const row = await AuthToken.findOneAndDelete({ type, hash: sha256(secret), expiresAt: { $gt: new Date() } });
  const user = row && (await users.findById(row.user).select("+passwordHash"));
  if (!user) throw new ApiError(400, "This link is invalid or has expired", "INVALID_TOKEN");
  return user;
}

async function sendLink(user, { type, minutes, path, subject, intro }) {
  const { secret } = await issueToken(user, type, minutes);
  const url = `${getConfig().appUrl}/${path}?token=${secret}`;
  return sendMail({
    fromName: "YourTube Security",
    to: user.email,
    subject,
    html: `<p>Hi ${escapeHtml(user.name || "there")},</p><p>${intro}</p>
           <p><a href="${url}">${url}</a></p>
           <p>If you did not ask for this, you can ignore this e-mail.</p>`,
  });
}

const sendVerification = (user) =>
  sendLink(user, {
    type: "verify",
    minutes: 24 * 60,
    path: "verify-email",
    subject: "Verify your YourTube e-mail address",
    intro: "Confirm your e-mail address to finish creating your account. The link is valid for 24 hours.",
  });

const session = async (req, res, user, status = 200) => {
  const accessToken = await startSession(req, res, user);
  return ok(res, { user: toAccount(user), accessToken }, status);
};

/** Signs the user in, or asks for the e-mailed code first when that is switched on. */
async function completeSignIn(req, res, user) {
  if (user.status !== "active") throw new ApiError(403, "This account is suspended", "ACCOUNT_SUSPENDED");
  if (!user.username) {
    user.username = await uniqueUsername(user.email.split("@")[0]);
    await user.save();
  }
  if (!getConfig().requireLoginOtp) return session(req, res, user);

  const code = String(randomInt(100000, 1000000));
  const { id } = await issueToken(user, "otp", 10, code);
  const mail = await sendMail({
    fromName: "YourTube Security",
    to: user.email,
    subject: "Your YourTube sign-in code",
    html: `<p>Your sign-in code is <b style="font-size:22px">${code}</b>. It is valid for 10 minutes.</p>`,
  });
  if (!mail.sent) throw new ApiError(502, "The sign-in code could not be sent");
  return ok(res, { otpRequired: true, challenge: id });
}

export const register = async (req, res) => {
  const { name, email, password } = req.valid.body;
  if (!canDeliverMail()) throw new ApiError(503, "Registration needs e-mail to be configured on the server");
  if (await users.exists({ email })) {
    throw new ApiError(409, "An account with this e-mail already exists. Sign in or reset your password.");
  }
  const user = await users.create({
    name,
    email,
    username: await uniqueUsername(email.split("@")[0]),
    passwordHash: await hashPassword(password),
  });
  const mail = await sendVerification(user);
  return ok(res, { email: user.email, verificationSent: mail.sent }, 201);
};

export const login = async (req, res) => {
  const { email, password } = req.valid.body;
  const user = await users.findOne({ email }).select("+passwordHash");
  const matches = await bcrypt.compare(password, user?.passwordHash || DUMMY_HASH);
  if (!user?.passwordHash || !matches) {
    throw new ApiError(401, "Wrong e-mail or password", "INVALID_CREDENTIALS");
  }
  if (!user.emailVerified) {
    throw new ApiError(403, "Verify your e-mail address before signing in", "EMAIL_NOT_VERIFIED");
  }
  return completeSignIn(req, res, user);
};

export const google = (verifyGoogleToken) => async (req, res) => {
  const profile = await verifyGoogleToken(req.valid.body.idToken);
  let user = await users.findOne({ email: profile.email }).select("+passwordHash");

  if (!user) {
    user = await users.create({
      email: profile.email,
      name: profile.name,
      image: profile.image,
      firebaseUid: profile.uid,
      emailVerified: true,
      username: await uniqueUsername(profile.email.split("@")[0]),
    });
  } else {
    if (!user.emailVerified) {
      // Whoever registered this address never proved they own it; Google's owner has.
      user.passwordHash = undefined;
      await endSessions(user._id);
    }
    user.firebaseUid = profile.uid;
    user.emailVerified = true;
    user.name ||= profile.name;
    user.image ||= profile.image;
    await user.save();
  }
  return completeSignIn(req, res, user);
};

export const verifyOtp = async (req, res) => {
  const { challenge, code } = req.valid.body;
  // Count the attempt first so parallel guesses cannot skip the limit.
  const row = await AuthToken.findOneAndUpdate(
    { _id: challenge, type: "otp", attempts: { $lt: 5 }, expiresAt: { $gt: new Date() } },
    { $inc: { attempts: 1 } }
  );
  if (!row || row.hash !== sha256(code)) throw new ApiError(400, "Wrong or expired code", "INVALID_CODE");
  if (!(await AuthToken.findByIdAndDelete(row._id))) throw new ApiError(400, "Wrong or expired code", "INVALID_CODE");
  const user = await users.findById(row.user).select("+passwordHash");
  if (!user || user.status !== "active") throw new ApiError(403, "This account cannot sign in");
  return session(req, res, user);
};

export const verifyEmail = async (req, res) => {
  const user = await consumeToken("verify", req.valid.body.token);
  user.emailVerified = true;
  await user.save();
  return ok(res, { verified: true });
};

// These two answer the same whether or not the account exists.
export const resendVerification = async (req, res) => {
  const user = await users.findOne({ email: req.valid.body.email });
  if (user && !user.emailVerified) await sendVerification(user);
  return ok(res, { sent: true });
};

export const forgotPassword = async (req, res) => {
  if (!canDeliverMail()) throw new ApiError(503, "Password reset needs e-mail to be configured on the server");
  const user = await users.findOne({ email: req.valid.body.email });
  if (user?.status === "active") {
    await sendLink(user, {
      type: "reset",
      minutes: 60,
      path: "reset-password",
      subject: "Reset your YourTube password",
      intro: "Use this link to choose a new password. It is valid for one hour.",
    });
  }
  return ok(res, { sent: true });
};

const securityNotice = (user, what) =>
  sendMail({
    fromName: "YourTube Security",
    to: user.email,
    subject: `YourTube: ${what}`,
    html: `<p>Hi ${escapeHtml(user.name || "there")},</p><p>${what}. If this was not you, reset your password now.</p>`,
  });

export const resetPassword = async (req, res) => {
  const user = await consumeToken("reset", req.valid.body.token);
  user.passwordHash = await hashPassword(req.valid.body.password);
  user.emailVerified = true; // the link proved ownership of the address
  await user.save();
  await endSessions(user._id);
  await securityNotice(user, "Your password was changed");
  return ok(res, { reset: true });
};

export const changePassword = async (req, res) => {
  const { currentPassword, password } = req.valid.body;
  const user = await users.findById(req.user._id).select("+passwordHash");
  if (user.passwordHash && !(await bcrypt.compare(currentPassword || "", user.passwordHash))) {
    throw new ApiError(400, "Your current password is wrong", "INVALID_CREDENTIALS");
  }
  user.passwordHash = await hashPassword(password);
  await user.save();
  await endSessions(user._id, { except: req.sessionId });
  await securityNotice(user, "Your password was changed");
  return ok(res, { changed: true });
};

export const refresh = async (req, res) => {
  const { user, accessToken } = await refreshSession(req, res);
  return ok(res, { user: toAccount(user), accessToken });
};

export const logout = async (req, res) => {
  const cookie = readCookie(req);
  // Only the holder of the current or previous token may end the session.
  if (cookie) {
    const hash = sha256(cookie.secret);
    await Session.deleteOne({ _id: cookie.sessionId, $or: [{ tokenHash: hash }, { previousHash: hash }] });
  }
  clearCookie(res);
  return ok(res, { signedOut: true });
};

export const logoutEverywhere = async (req, res) => {
  await endSessions(req.user._id);
  clearCookie(res);
  return ok(res, { signedOut: true });
};

export const account = async (req, res) => {
  const user = await users.findById(req.user._id).select("+passwordHash");
  const sessions = await Session.find({ user: user._id }).sort({ lastUsedAt: -1 }).lean();
  return ok(res, {
    providers: { password: Boolean(user.passwordHash), google: Boolean(user.firebaseUid) },
    sessions: sessions.map((s) => ({
      _id: s._id,
      userAgent: s.userAgent,
      lastUsedAt: s.lastUsedAt,
      createdAt: s.createdAt,
      current: String(s._id) === String(req.sessionId),
    })),
  });
};

export const revokeSession = async (req, res) => {
  const removed = await Session.findOneAndDelete({ _id: req.valid.params.id, user: req.user._id });
  if (!removed) throw new ApiError(404, "Session not found");
  return ok(res, { removed: true });
};
