// Starts the real API on a throwaway database for browser tests. Nothing is kept.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MongoMemoryServer } from "mongodb-memory-server";

const mongo = await MongoMemoryServer.create();
Object.assign(process.env, {
  NODE_ENV: "test", // keeps real credentials in server/.env from being loaded
  PORT: process.env.PORT || "5055",
  DB_URL: `${mongo.getUri()}e2e`,
  CORS_ORIGINS: "http://localhost:3100",
  UPLOAD_DIR: fs.mkdtempSync(path.join(os.tmpdir(), "yourtube-e2e-")),
  ALLOW_TEST_PAYMENTS: "true",
  APP_URL: "http://localhost:3100",
  MAIL_OUTBOX: path.join(os.tmpdir(), "yourtube-e2e-outbox.jsonl"),
  AUTH_RATE_LIMIT: "100",
});

fs.rmSync(process.env.MAIL_OUTBOX, { force: true });
await import("../index.js");
