import test, { after, before, describe } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import jwt from "jsonwebtoken";
import request from "supertest";
import { failed, okBody, PASSWORD, startTestApp } from "./helpers.js";

let t, users, Session, AuthToken;
const googleProfiles = {
  "google-token-for-new-person": { uid: "g-1", email: "gina@example.com", name: "Gina", image: "https://img.example/g.png" },
  "google-token-for-squatted-address": { uid: "g-2", email: "victim@example.com", name: "Vic" },
};

before(async () => {
  t = await startTestApp({
    verifyGoogleToken: async (token) => {
      if (googleProfiles[token]) return googleProfiles[token];
      const { ApiError } = await import("../utils/http.js");
      throw new ApiError(401, "bad token", "INVALID_GOOGLE_TOKEN");
    },
  });
  users = (await import("../models/Auth.js")).default;
  Session = (await import("../models/Session.js")).default;
  AuthToken = (await import("../models/AuthToken.js")).default;
});
after(() => t.stop());

const post = (url, body) => request(t.app).post(`/api/auth/${url}`).send(body);
const cookieOf = (res) => res.headers["set-cookie"]?.[0];

describe("registration and e-mail verification", () => {
  const email = "nina@example.com";

  test("weak input is rejected", async () => {
    failed(await post("register", { name: "N", email: "nope", password: PASSWORD }), 400);
    failed(await post("register", { name: "N", email, password: "short1" }), 400);
    failed(await post("register", { name: "N", email, password: "lettersonly" }), 400);
    failed(await post("register", { name: "N", email, password: `1a${"é".repeat(40)}` }), 400);
  });

  test("register stores a bcrypt hash and requires verification", async () => {
    okBody(await post("register", { name: "Nina", email: "  Nina@Example.com ", password: PASSWORD }), 201);
    const stored = await users.findOne({ email }).select("+passwordHash").lean();
    assert.match(stored.passwordHash, /^\$2[aby]\$12\$/);
    assert.equal(stored.username, "nina");
    failed(await post("register", { name: "x", email, password: PASSWORD }), 409);
    failed(await post("login", { email, password: PASSWORD }), 403, "EMAIL_NOT_VERIFIED");
    failed(await post("login", { email, password: "wrong-pass-1" }), 401, "INVALID_CREDENTIALS");
  });

  test("the link works once", async () => {
    const token = t.linkToken(email);
    okBody(await post("verify-email", { token }));
    failed(await post("verify-email", { token }), 400, "INVALID_TOKEN");
    const res = await post("login", { email, password: PASSWORD });
    const data = okBody(res);
    assert.equal(data.user.emailVerified, true);
    assert.equal(data.user.passwordHash, undefined);
    assert.match(cookieOf(res), /yt_refresh=.*; Path=\/api\/auth;.*HttpOnly; SameSite=Lax/);
  });

  test("unknown addresses are not revealed", async () => {
    okBody(await post("forgot-password", { email: "ghost@example.com" }));
    okBody(await post("resend-verification", { email: "ghost@example.com" }));
    assert.equal(t.mails("ghost@example.com").length, 0);
    failed(await post("login", { email: "ghost@example.com", password: PASSWORD }), 401, "INVALID_CREDENTIALS");
  });
});

describe("sessions", () => {
  test("access tokens are checked", async () => {
    const me = await t.signUp("Sam", "sam@example.com");
    assert.equal(okBody(await me.get("/api/users/me")).email, "sam@example.com");
    failed(await request(t.app).get("/api/users/me"), 401);
    failed(await request(t.app).get("/api/users/me").set("Authorization", "Bearer junk"), 401);
    const forged = jwt.sign({ sid: "0123456789abcdef01234567" }, "some-other-secret", { subject: me.user._id });
    failed(await request(t.app).get("/api/users/me").set("Authorization", `Bearer ${forged}`), 401);
    const expired = jwt.sign({ sid: "x", exp: 1 }, t.config.jwtSecret, { subject: me.user._id });
    failed(await request(t.app).get("/api/users/me").set("Authorization", `Bearer ${expired}`), 401, "TOKEN_EXPIRED");
  });

  test("refresh rotates the cookie and reuse of an old one ends the session", async () => {
    const login = await post("login", { email: "sam@example.com", password: PASSWORD });
    const first = cookieOf(login).split(";")[0];
    const refresh = (cookie) => post("refresh", {}).set("Cookie", cookie);

    const rotated = await refresh(first);
    okBody(rotated);
    const second = cookieOf(rotated).split(";")[0];
    assert.notEqual(second, first);

    // A second tab using the previous token right away is tolerated, without a new cookie.
    const race = await refresh(first);
    okBody(race);
    assert.equal(cookieOf(race), undefined);

    await Session.updateMany({}, { rotatedAt: new Date(Date.now() - 60_000) });
    failed(await refresh(first), 401, "SESSION_EXPIRED");
    failed(await refresh(second), 401, "SESSION_EXPIRED");
    failed(await post("refresh", {}), 401, "SESSION_EXPIRED");
  });

  test("other websites cannot use the cookie", async () => {
    failed(await post("refresh", {}).set("Origin", "https://evil.example"), 403);
  });

  test("logout revokes at once; devices can be listed and removed", async () => {
    const laptop = await t.signIn("sam@example.com");
    const phone = await t.signIn("sam@example.com");
    const account = okBody(await laptop.get("/api/auth/account"));
    assert.deepEqual(account.providers, { password: true, google: false });
    assert.equal(account.sessions.filter((s) => s.current).length, 1);

    okBody(await phone.post("/api/auth/logout"));
    failed(await phone.get("/api/users/me"), 401, "SESSION_EXPIRED");
    failed(await phone.post("/api/auth/refresh"), 401);
    okBody(await laptop.get("/api/users/me"));

    const tablet = await t.signIn("sam@example.com");
    const list = okBody(await laptop.get("/api/auth/account")).sessions;
    const otherId = list.find((s) => !s.current)._id;
    okBody(await laptop.delete(`/api/auth/sessions/${otherId}`));
    okBody(await laptop.post("/api/auth/logout-all"));
    failed(await laptop.get("/api/users/me"), 401);
    failed(await tablet.get("/api/users/me"), 401);
  });

  test("suspended accounts are locked out", async () => {
    const me = await t.signIn("sam@example.com");
    await users.updateOne({ _id: me.user._id }, { status: "suspended" });
    failed(await me.get("/api/users/me"), 403, "ACCOUNT_SUSPENDED");
    failed(await me.post("/api/auth/refresh"), 401);
    failed(await post("login", { email: "sam@example.com", password: PASSWORD }), 403, "ACCOUNT_SUSPENDED");
  });
});

describe("passwords", () => {
  const email = "pat@example.com";

  test("reset by e-mail replaces the password and ends sessions", async () => {
    const me = await t.signUp("Pat", email);
    okBody(await post("forgot-password", { email }));
    const token = t.linkToken(email);
    okBody(await post("reset-password", { token, password: "brand-new-pass-2" }));
    failed(await post("reset-password", { token, password: "brand-new-pass-3" }), 400);
    failed(await me.get("/api/users/me"), 401);
    failed(await post("login", { email, password: PASSWORD }), 401);
    okBody(await post("login", { email, password: "brand-new-pass-2" }));
    assert.match(t.mails(email).at(-1).subject, /password was changed/);
  });

  test("expired links are refused", async () => {
    okBody(await post("forgot-password", { email }));
    await AuthToken.updateMany({ type: "reset" }, { expiresAt: new Date(Date.now() - 1000) });
    failed(await post("reset-password", { token: t.linkToken(email), password: "another-pass-4" }), 400);
  });

  test("change password needs the current one and signs out other devices", async () => {
    const here = await t.signIn(email, "brand-new-pass-2");
    const there = await t.signIn(email, "brand-new-pass-2");
    failed(await here.post("/api/auth/change-password").send({ currentPassword: "nope", password: PASSWORD }), 400);
    okBody(await here.post("/api/auth/change-password").send({ currentPassword: "brand-new-pass-2", password: PASSWORD }));
    okBody(await here.get("/api/users/me"));
    failed(await there.get("/api/users/me"), 401);
  });
});

describe("Google sign-in", () => {
  test("creates a verified account", async () => {
    const data = okBody(await post("google", { idToken: "google-token-for-new-person" }));
    assert.equal(data.user.email, "gina@example.com");
    assert.equal(data.user.emailVerified, true);
    assert.ok(data.accessToken);
    okBody(await post("google", { idToken: "google-token-for-new-person" }));
    assert.equal(await users.countDocuments({ email: "gina@example.com" }), 1);
    failed(await post("google", { idToken: "not-a-real-google-token" }), 401, "INVALID_GOOGLE_TOKEN");
  });

  test("an unverified password account cannot be used to hijack it", async () => {
    okBody(await post("register", { name: "Squatter", email: "victim@example.com", password: PASSWORD }), 201);
    okBody(await post("google", { idToken: "google-token-for-squatted-address" }));
    failed(await post("login", { email: "victim@example.com", password: PASSWORD }), 401);
  });

  test("the real verifier checks signature, audience, expiry and provider", async () => {
    const { createGoogleVerifier } = await import("../services/google.js");
    const pair = () => generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
    const google = pair();
    const verify = createGoogleVerifier("my-project", async () => ({ certs: { k1: google.publicKey }, expiresAt: Date.now() + 60_000 }));
    const claims = { email: "A@B.com", email_verified: true, firebase: { sign_in_provider: "google.com" } };
    const sign = (extra = {}, options = {}, key = google.privateKey) =>
      jwt.sign({ ...claims, ...extra }, key, { algorithm: "RS256", keyid: "k1", subject: "uid", audience: "my-project", issuer: "https://securetoken.google.com/my-project", expiresIn: 60, ...options });

    assert.equal((await verify(sign())).email, "a@b.com");
    for (const bad of [
      sign({}, { audience: "someone-else" }),
      sign({}, { issuer: "https://evil.example" }),
      sign({}, { expiresIn: -10 }),
      sign({}, { keyid: "unknown" }),
      sign({ email_verified: false }),
      sign({ firebase: { sign_in_provider: "password" } }),
      sign({}, {}, pair().privateKey),
      jwt.sign(claims, "shared-secret", { keyid: "k1" }),
    ]) {
      await assert.rejects(verify(bad), { status: 401 });
    }
  });
});

describe("sign-in code", () => {
  test("no session until the e-mailed code is entered, with limited guesses", async () => {
    await t.signUp("Otto", "otto@example.com");
    t.config.requireLoginOtp = true;
    try {
      const start = await post("login", { email: "otto@example.com", password: PASSWORD });
      const { challenge, otpRequired, accessToken } = okBody(start);
      assert.equal(otpRequired, true);
      assert.equal(accessToken, undefined);
      assert.equal(cookieOf(start), undefined);
      const code = /<b[^>]*>(\d{6})<\/b>/.exec(t.mails("otto@example.com").at(-1).html)[1];
      const wrong = code === "111111" ? "222222" : "111111";
      failed(await post("otp/verify", { challenge, code: wrong }), 400, "INVALID_CODE");
      assert.ok(okBody(await post("otp/verify", { challenge, code })).accessToken);
      failed(await post("otp/verify", { challenge, code }), 400);

      const second = okBody(await post("login", { email: "otto@example.com", password: PASSWORD }));
      const right = /<b[^>]*>(\d{6})<\/b>/.exec(t.mails("otto@example.com").at(-1).html)[1];
      for (let i = 0; i < 5; i += 1) failed(await post("otp/verify", { challenge: second.challenge, code: right === "111111" ? "222222" : "111111" }), 400);
      failed(await post("otp/verify", { challenge: second.challenge, code: right }), 400);
    } finally {
      t.config.requireLoginOtp = false;
    }
  });
});

describe("abuse protection", () => {
  test("a broken mail account is reported, not thrown", async (context) => {
    const nodemailer = (await import("nodemailer")).default;
    const { sendMail } = await import("../services/mailer.js");
    context.mock.method(nodemailer, "createTransport", () => ({ sendMail: async () => Promise.reject(new Error("535")) }));
    const printed = context.mock.method(console, "log", () => {});
    t.config.email = { user: "a@b.c", pass: "wrong" };
    try {
      assert.deepEqual(await sendMail({ to: "x@y.z", subject: "s", html: "h" }), { sent: false, reason: "E-mail delivery failed" });
      assert.match(printed.mock.calls[0].arguments[0], /Undelivered message for x@y\.z/);
    } finally {
      t.config.email = null;
    }
  });

  test("repeated attempts are limited per address and e-mail", async () => {
    const app = t.createApp({ ...t.config, authRateLimit: 2 });
    const attempt = (email) => request(app).post("/api/auth/login").send({ email, password: "wrong-pass-1" });
    failed(await attempt("a@x.com"), 401);
    failed(await attempt("a@x.com"), 401);
    failed(await attempt("a@x.com"), 429, "TOO_MANY_REQUESTS");
    failed(await attempt("b@x.com"), 401);
  });

  test("production needs a real secret", async () => {
    const { loadConfig } = await import("../config/env.js");
    const base = { DB_URL: "mongodb://x", NODE_ENV: "production", CORS_ORIGINS: "https://a.b" };
    assert.throws(() => loadConfig(base), /JWT_SECRET/);
    assert.throws(() => loadConfig({ ...base, JWT_SECRET: "short" }), /32/);
    assert.equal(loadConfig({ ...base, JWT_SECRET: "x".repeat(32) }).appUrl, "https://a.b");
  });
});

describe("profile, roles and migration", () => {
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  let me, admin;

  test("edit profile; usernames are unique; privileged fields are ignored", async () => {
    me = await t.signUp("Uma", "uma@example.com");
    admin = await t.signUp("Ada", "ada@example.com");
    const updated = okBody(
      await me.patch("/api/users/me").send({ username: "Uma_Dev", channelname: "Uma Builds", socialLinks: { github: "https://github.com/uma" }, role: "admin", isPremium: true })
    );
    assert.equal(updated.username, "uma_dev");
    assert.equal(updated.role, "user");
    assert.equal(updated.isPremium, false);
    assert.equal(updated.socialLinks.github, "https://github.com/uma");
    failed(await admin.patch("/api/users/me").send({ username: "uma_dev" }), 409);
    failed(await me.patch("/api/users/me").send({ socialLinks: { website: "javascript:alert(1)" } }), 400);
    const publicView = okBody(await request(t.app).get(`/api/users/${me.user._id}`));
    for (const secret of ["email", "role", "passwordHash", "plan"]) assert.equal(publicView[secret], undefined, secret);
  });

  test("profile picture is checked by content", async () => {
    const send = (buffer) => me.post("/api/users/me/avatar").attach("image", buffer, { filename: "a.png", contentType: "image/png" });
    failed(await send(Buffer.from("<script>alert(1)</script>")), 415);
    const first = okBody(await send(PNG)).image;
    assert.match(first, /^\/uploads\/avatars\/.+\.png$/);
    assert.equal((await request(t.app).get(first)).status, 200);
    okBody(await send(PNG));
    assert.equal((await request(t.app).get(first)).status, 404);
    failed(await send(Buffer.concat([PNG, Buffer.alloc(3 * 1024 * 1024)])), 413);
  });

  test("only administrators change roles", async () => {
    const url = `/api/users/${me.user._id}/role`;
    failed(await admin.patch(url).send({ role: "admin" }), 403);
    failed(await admin.post("/api/videos/external").send({ title: "x", videoUrl: "https://example.com/a.mp4" }), 403);
    await users.updateOne({ _id: admin.user._id }, { role: "admin" });
    assert.equal(okBody(await admin.patch(url).send({ role: "admin" })).role, "admin");
    failed(await admin.patch(`/api/users/${admin.user._id}/role`).send({ role: "user" }), 400);
    okBody(await admin.post("/api/videos/external").send({ title: "x", videoUrl: "https://example.com/a.mp4" }), 201);
  });

  test("old accounts are migrated without deleting anything", async () => {
    const { migrateUsers } = await import("../scripts/migrateUsers.js");
    await users.collection.insertOne({ email: "Old.Timer@Example.com", name: "Old" });
    const quiet = { log: () => {} };
    assert.equal((await migrateUsers(quiet)).changed, 1);
    assert.ok(await users.collection.findOne({ email: "Old.Timer@Example.com" }));
    assert.equal((await migrateUsers({ ...quiet, apply: true })).changed, 1);
    const migrated = await users.collection.findOne({ email: "old.timer@example.com" });
    assert.equal(migrated.username, "oldtimer");
    assert.equal((await migrateUsers({ ...quiet, apply: true })).changed, 0);
  });
});
