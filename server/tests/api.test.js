import test, { after, before, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import request from "supertest";
import { io as ioClient } from "socket.io-client";
import { failed, okBody, startTestApp, uploadVideo } from "./helpers.js";

let t, app, config, db, History, Video, processingIdle;

before(async () => {
  t = await startTestApp();
  ({ app, config, db } = t);
  History = (await import("../models/history.js")).default;
  Video = (await import("../models/Video.js")).default;
  ({ processingIdle } = await import("../services/processing.js"));
});
after(() => t.stop());

const MISSING = "0123456789abcdef01234567";
let user, other, third, video;

describe("foundation", () => {
  test("health reports the database", async () => {
    assert.equal(okBody(await request(app).get("/api/health")).database, "connected");
  });
  test("errors share one shape", async () => {
    failed(await request(app).get("/nope"), 404, "NOT_FOUND");
    failed(await request(app).get("/api/videos/abc"), 400, "VALIDATION_ERROR");
    failed(await request(app).get(`/api/videos/${MISSING}`), 404);
    failed(await request(app).post("/api/auth/login").set("Content-Type", "application/json").send("{bad"), 400);
  });
  test("CORS only reflects configured origins", async () => {
    const good = await request(app).get("/api/health").set("Origin", "http://localhost:3000");
    assert.equal(good.headers["access-control-allow-origin"], "http://localhost:3000");
    const bad = await request(app).get("/api/health").set("Origin", "https://evil.example");
    assert.equal(bad.headers["access-control-allow-origin"], undefined);
  });
  test("configuration is validated", async () => {
    const { loadConfig } = await import("../config/env.js");
    assert.throws(() => loadConfig({}), /DB_URL/);
    assert.throws(() => loadConfig({ DB_URL: "http://x" }), /mongodb/);
    assert.throws(() => loadConfig({ DB_URL: "mongodb://x", NODE_ENV: "production" }), /CORS_ORIGINS/);
    const prod = loadConfig({ DB_URL: "mongodb://x", NODE_ENV: "production", JWT_SECRET: "x".repeat(32), CORS_ORIGINS: "https://a.b/", ALLOW_TEST_PAYMENTS: "true" });
    assert.equal(prod.allowTestPayments, false);
    assert.deepEqual(prod.corsOrigins, ["https://a.b"]);
    assert.equal(loadConfig({ DB_URL: "mongodb://x", RAZORPAY_KEY_ID: "rzp_test_YourTestKeyHere", RAZORPAY_KEY_SECRET: "s" }).razorpay, null);
  });
});

describe("users and channels", () => {
  test("accounts, a channel, and no injection through e-mail", async () => {
    user = await t.signUp("Asha", "a@example.com");
    other = await t.signUp("Ben", "b@example.com");
    third = await t.signUp("Cy", "c@example.com");
    failed(await request(app).post("/api/auth/login").send({ email: { $ne: null }, password: "x" }), 400);
    okBody(await user.patch("/api/users/me").send({ channelname: "Asha Codes", description: "hi" }));
    const profile = okBody(await request(app).get(`/api/users/${user.user._id}`));
    assert.equal(profile.channelname, "Asha Codes");
    assert.equal(profile.email, undefined);
    failed(await user.patch("/api/users/me").send({ channelname: " " }), 400);
  });

  test("every private route refuses anonymous callers", async () => {
    const routes = [
      ["get", "/api/users/me"], ["patch", "/api/users/me"], ["post", "/api/users/me/avatar"], ["post", "/api/uploads"],
      ["post", "/api/videos/external"], ["post", "/api/comments"], ["post", "/api/comments/translate"],
      ["patch", `/api/comments/${MISSING}`], ["delete", `/api/comments/${MISSING}`], ["post", `/api/comments/${MISSING}/like`],
      ["get", "/api/reactions/liked"], ["post", `/api/reactions/${MISSING}/like`], ["get", "/api/watch-later"],
      ["post", `/api/watch-later/${MISSING}`], ["get", "/api/history"], ["post", `/api/history/${MISSING}`],
      ["delete", `/api/history/${MISSING}`], ["get", "/api/downloads"], ["post", `/api/downloads/${MISSING}`],
      ["post", "/api/payments/order"], ["post", "/api/payments/upgrade"], ["get", "/api/auth/account"],
    ];
    for (const [method, url] of routes) failed(await request(app)[method](url), 401);
  });
});

describe("videos", () => {
  const announce = (who, body = {}) => who.post("/api/uploads").send({ fileName: "a.mp4", size: 100, videotitle: "Upload", ...body });
  const media = () => fs.readdirSync(`${t.uploadDir}-media`, { recursive: true }).length;

  test("upload, list, search and fetch", async () => {
    // The uploader and channel name come from the session, whatever the request says.
    video = await uploadVideo(user, { uploader: MISSING, videochanel: "Impostor" }, { fileName: "my clip.mp4" });
    await processingIdle();
    assert.equal(video.uploader, user.user._id);
    assert.equal(video.videochanel, "Asha Codes");
    assert.equal(okBody(await request(app).get("/api/videos")).items.length, 1);
    assert.equal(okBody(await request(app).get("/api/videos?q=first")).items.length, 1);
    assert.equal(okBody(await request(app).get("/api/videos?q=.*zzz")).items.length, 0);
    assert.equal(okBody(await request(app).get(`/api/videos?uploader=${other.user._id}`)).items.length, 0);
    assert.equal(okBody(await request(app).get(`/api/videos/${video._id}`)).videotitle, "First upload");
  });

  test("rejected uploads leave nothing behind", async () => {
    const before = media();
    failed(await announce(user, { fileName: "a.avi" }), 415);
    failed(await announce(user, { size: 2 * 1024 * 1024 }), 413);
    failed(await announce(user, { videotitle: "" }), 400);
    failed(await announce(other), 403);

    // The announced size is not trusted: the real file is limited too.
    const session = okBody(await announce(user), 201);
    const send = (buffer, filename) => user.post(`/api${session.target.url}`).attach("file", buffer, { filename, contentType: "video/mp4" });
    failed(await send(Buffer.from("x"), "a.html"), 415);
    failed(await send(Buffer.alloc(2 * 1024 * 1024), "big.mp4"), 413);
    failed(await user.post(`/api/uploads/${session.uploadId}/complete`), 409);
    failed(await other.post(`/api${session.target.url}`), 404);
    okBody(await user.delete(`/api/uploads/${session.uploadId}`));
    assert.equal(media(), before);
    assert.equal(await Video.countDocuments(), 1);
  });

  test("renaming the channel updates its videos", async () => {
    okBody(await user.patch("/api/users/me").send({ channelname: "Asha Writes Code" }));
    assert.equal(okBody(await request(app).get(`/api/videos/${video._id}`)).videochanel, "Asha Writes Code");
  });

  test("opening a video does not count a view", async () => {
    okBody(await request(app).get(`/api/videos/${video._id}`));
    assert.equal(okBody(await request(app).get(`/api/videos/${video._id}`)).views, 0);
    failed(await request(app).post(`/api/videos/${video._id}/view`), 404);
  });
});

describe("reactions", () => {
  const react = (kind, who = user) => who.post(`/api/reactions/${video._id}/${kind}`);

  test("like and dislike are exclusive and toggle", async () => {
    assert.deepEqual(okBody(await react("like")), { likes: 1, dislikes: 0, liked: true, disliked: false });
    okBody(await react("like", other));
    assert.deepEqual(okBody(await react("dislike")), { likes: 1, dislikes: 1, liked: false, disliked: true });
    assert.deepEqual(okBody(await user.get(`/api/reactions/${video._id}`)), { liked: false, disliked: true });
    assert.deepEqual(okBody(await react("dislike")), { likes: 1, dislikes: 0, liked: false, disliked: false });
    assert.equal(okBody(await other.get("/api/reactions/liked"))[0].videoid._id, video._id);
    assert.equal(okBody(await user.get("/api/reactions/liked")).length, 0);
  });

  test("corrupted totals are corrected", async () => {
    await Video.collection.updateOne({}, { $set: { Like: -5 } });
    assert.equal(okBody(await react("like")).likes, 2);
  });
});

describe("library", () => {
  test("watch later toggles, lists and is private", async () => {
    const url = `/api/watch-later/${video._id}`;
    assert.equal(okBody(await user.post(url)).saved, true);
    assert.equal(okBody(await user.get(url)).saved, true);
    assert.equal(okBody(await other.get(url)).saved, false);
    assert.equal(okBody(await user.get("/api/watch-later"))[0].videoid._id, video._id);
    assert.equal(okBody(await other.get("/api/watch-later")).length, 0);
    assert.equal(okBody(await user.post(url)).saved, false);
    failed(await user.post(`/api/watch-later/${MISSING}`), 404);
  });

  test("history keeps one entry per video and only its owner can remove it", async () => {
    for (let i = 0; i < 2; i += 1) okBody(await user.post(`/api/history/${video._id}`));
    assert.equal(await History.countDocuments(), 1);
    const [entry] = okBody(await user.get("/api/history"));
    failed(await other.delete(`/api/history/${entry._id}`), 404);
    okBody(await user.delete(`/api/history/${entry._id}`));
    assert.equal(okBody(await user.get("/api/history")).length, 0);
  });

  test("free users get one download per day", async () => {
    okBody(await user.post(`/api/downloads/${video._id}`));
    failed(await user.post(`/api/downloads/${video._id}`), 403, "DOWNLOAD_LIMIT");
    assert.equal(okBody(await user.get("/api/downloads")).length, 1);
  });
});

describe("comments", () => {
  let comment;
  test("post with author details, edit by the author only", async () => {
    comment = okBody(await other.post("/api/comments").send({ text: "Great video!", videoId: video._id, userId: user.user._id }), 201);
    assert.equal(comment.userId.name, "Ben");
    assert.equal(comment.city, "Unknown");
    assert.equal(okBody(await request(app).get(`/api/comments/${video._id}`)).items[0].userId.email, undefined);
    failed(await third.patch(`/api/comments/${comment._id}`).send({ text: "Hijack" }), 403);
    failed(await third.delete(`/api/comments/${comment._id}`), 403);
    assert.equal(okBody(await other.patch(`/api/comments/${comment._id}`).send({ text: "बहुत अच्छा" })).text, "बहुत अच्छा");
    failed(await other.post("/api/comments").send({ text: "<script>", videoId: video._id }), 400);
  });

  test("one vote per account; two different dislikes remove the comment", async () => {
    const vote = (who, kind) => who.post(`/api/comments/${comment._id}/${kind}`);
    assert.equal(okBody(await vote(user, "like")).likes, 1);
    assert.equal(okBody(await vote(user, "like")).likes, 0);
    assert.equal(okBody(await vote(user, "dislike")).dislikes, 1);
    assert.equal(okBody(await vote(user, "dislike")).dislikes, 0);
    assert.equal(okBody(await vote(user, "dislike")).removed, false);
    const listed = okBody(await request(app).get(`/api/comments/${video._id}`)).items[0];
    assert.equal(listed.likedBy ?? listed.dislikedBy, undefined);
    assert.equal(okBody(await vote(third, "dislike")).removed, true);
    assert.equal(okBody(await request(app).get(`/api/comments/${video._id}`)).items.length, 0);
  });

  test("the video's owner can delete comments on it", async () => {
    const extra = okBody(await other.post("/api/comments").send({ text: "Spam spam", videoId: video._id }), 201);
    okBody(await user.delete(`/api/comments/${extra._id}`));
  });

  test("translation input is restricted", async () => {
    failed(await user.post("/api/comments/translate").send({ text: "hi", targetLang: "en&x=1" }), 400);
  });
});

describe("premium", () => {
  test("free upgrades are only possible as explicit test payments", async () => {
    const pay = (body) => user.post("/api/payments/upgrade").send({ amount: 50, ...body });
    failed(await pay({ paymentId: "manual_test" }), 503);
    failed(await pay({ amount: 1, paymentId: "mock_1" }), 400);
    failed(await user.post("/api/payments/order").send({ amount: 50 }), 503);
    config.allowTestPayments = false;
    failed(await pay({ paymentId: "mock_1" }), 403);
    config.allowTestPayments = true;
    const data = okBody(await pay({ paymentId: "mock_1" }));
    assert.equal(data.plan, "Silver");
    assert.equal(okBody(await other.get("/api/users/me")).plan, "Free");
  });
});

describe("realtime", () => {
  test("only signed-in users connect, and presence uses their real id", async () => {
    const { attachRealtime } = await import("../realtime/index.js");
    const server = http.createServer(app);
    const io = attachRealtime(server, config);
    await new Promise((resolve) => server.listen(0, resolve));
    const url = `http://localhost:${server.address().port}`;

    const intruder = ioClient(url);
    const refusal = await new Promise((resolve) => intruder.on("connect_error", resolve));
    assert.equal(refusal.message, "UNAUTHENTICATED");
    intruder.close();

    const a = ioClient(url, { auth: { token: user.token } });
    const b = ioClient(url, { auth: { token: other.token } });
    const nextList = (socket, wanted) =>
      new Promise((resolve) => {
        const listen = (list) => {
          if (JSON.stringify(list) !== JSON.stringify(wanted)) return;
          socket.off("update-friends", listen);
          resolve(list);
        };
        socket.on("update-friends", listen);
      });
    const seesOther = nextList(a, [other.user._id]);
    a.emit("join-network");
    b.emit("join-network", { myId: "forged-id" });
    await seesOther;
    const seesNobody = nextList(a, []);
    b.disconnect();
    await seesNobody;
    a.disconnect();
    await new Promise((resolve) => io.close(resolve));
  });
});

describe("database outage", () => {
  test("API answers 503 instead of hanging", async () => {
    await db.disconnectDB();
    failed(await request(app).get("/api/videos"), 503);
    assert.equal((await request(app).get("/api/health")).status, 503);
    await db.connectDB(config.dbUrl, { retries: 1 });
  });
});
