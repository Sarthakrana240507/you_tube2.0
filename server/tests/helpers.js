import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";

export const PASSWORD = "correct-horse-9";

const clips = new Map();
/** A real, tiny video made with FFmpeg, so that processing has something to work on. */
export function sampleVideo({ width = 320, height = 240, seconds = 1 } = {}) {
  const key = `${width}x${height}x${seconds}`;
  if (!clips.has(key)) {
    const file = path.join(os.tmpdir(), `yourtube-clip-${process.pid}-${key}.mp4`);
    execFileSync("ffmpeg", [
      "-y", "-loglevel", "error",
      "-f", "lavfi", "-i", `testsrc=size=${width}x${height}:rate=24:duration=${seconds}`,
      "-f", "lavfi", "-i", `sine=duration=${seconds}`,
      "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", file,
    ]);
    clips.set(key, fs.readFileSync(file));
    fs.rmSync(file);
  }
  return clips.get(key);
}

/** The whole upload: announce, send, confirm. Returns the video, still being processed. */
export async function uploadVideo(who, details = {}, { buffer = sampleVideo(), fileName = "clip.mp4" } = {}) {
  const session = okBody(
    await who.post("/api/uploads").send({ fileName, size: buffer.length, videotitle: "First upload", publish: true, ...details }),
    201
  );
  okBody(await who.post(`/api${session.target.url}`).attach("file", buffer, { filename: fileName, contentType: "video/mp4" }));
  return okBody(await who.post(`/api/uploads/${session.uploadId}/complete`), 201);
}

export async function startTestApp({ verifyGoogleToken } = {}) {
  const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), "yourtube-test-"));
  const outbox = path.join(uploadDir, "..", `${path.basename(uploadDir)}-outbox.jsonl`);
  const mongo = await MongoMemoryServer.create();
  Object.assign(process.env, {
    NODE_ENV: "test",
    DB_URL: `${mongo.getUri()}test`,
    UPLOAD_DIR: uploadDir,
    MAX_UPLOAD_MB: "1",
    ALLOW_TEST_PAYMENTS: "true",
    AUTH_RATE_LIMIT: "1000",
    MAIL_OUTBOX: outbox,
  });
  const config = (await import("../config/env.js")).getConfig();
  const db = await import("../config/db.js");
  const { createApp } = await import("../app.js");
  const app = createApp(config, { verifyGoogleToken });
  await db.connectDB(config.dbUrl, { retries: 1 });
  const mongoose = (await import("mongoose")).default;
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));

  const mails = (to) =>
    fs.existsSync(outbox)
      ? fs.readFileSync(outbox, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((m) => m.to === to)
      : [];
  const linkToken = (to) => /token=([\w-]+)/.exec(mails(to).at(-1).html)[1];

  /** Registers, verifies and signs in. `agent` keeps the refresh cookie. */
  async function signUp(name, email) {
    okBody(await request(app).post("/api/auth/register").send({ name, email, password: PASSWORD }), 201);
    okBody(await request(app).post("/api/auth/verify-email").send({ token: linkToken(email) }));
    return signIn(email);
  }

  async function signIn(email, password = PASSWORD) {
    const agent = request.agent(app);
    const data = okBody(await agent.post("/api/auth/login").send({ email, password }));
    return client(agent, data);
  }

  function client(agent, data) {
    const bearer = { Authorization: `Bearer ${data.accessToken}` };
    const call = (method) => (url) => agent[method](url).set(bearer);
    return {
      agent,
      user: data.user,
      token: data.accessToken,
      get: call("get"),
      post: call("post"),
      patch: call("patch"),
      put: call("put"),
      delete: call("delete"),
    };
  }

  async function stop() {
    await db.disconnectDB();
    await mongo.stop();
    (await import("../services/processing.js")).stopProcessing();
    fs.rmSync(uploadDir, { recursive: true, force: true });
    fs.rmSync(`${uploadDir}-media`, { recursive: true, force: true });
    fs.rmSync(outbox, { force: true });
  }

  return { app, config, db, uploadDir, mails, linkToken, signUp, signIn, client, createApp, stop };
}

export const okBody = (res, status = 200) => {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.success, true);
  return res.body.data;
};

export const failed = (res, status, code) => {
  assert.equal(res.status, status, JSON.stringify(res.body));
  assert.equal(res.body.success, false);
  assert.ok(res.body.error.message);
  if (code) assert.equal(res.body.error.code, code);
};
