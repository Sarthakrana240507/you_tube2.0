import test, { after, before, describe } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { failed, okBody, sampleVideo, startTestApp, uploadVideo } from "./helpers.js";

let t, app, ViewLog, History, Video, processing, users;
let creator, fan, other, video, long;

const watch = (who, id, body) => (who ?? request(app)).post(`/api/videos/${id}/watch`).send(body);
const views = async (id) => okBody(await request(app).get(`/api/videos/${id}`)).views;
/** Moves a viewer's last report back in time, as if it had been sent earlier. */
const aged = (id, seconds) =>
  ViewLog.updateMany({ videoid: id }, { $set: { lastPingAt: new Date(Date.now() - seconds * 1000) } });

before(async () => {
  t = await startTestApp();
  ({ app } = t);
  ViewLog = (await import("../models/ViewLog.js")).default;
  History = (await import("../models/history.js")).default;
  Video = (await import("../models/Video.js")).default;
  users = (await import("../models/Auth.js")).default;
  processing = await import("../services/processing.js");
  creator = await t.signUp("Cleo", "cleo@example.com");
  fan = await t.signUp("Fay", "fay@example.com");
  other = await t.signUp("Otto", "otto@example.com");
  okBody(await creator.patch("/api/users/me").send({ channelname: "Cleo Makes" }));
  video = await uploadVideo(creator, { videotitle: "Short clip", tags: ["Guitar", "lesson"], category: "music" }, { buffer: sampleVideo({ seconds: 4 }) });
  await processing.processingIdle();
  // Long enough that the 30 second rule applies.
  long = await uploadVideo(creator, { videotitle: "Long talk" }, { buffer: sampleVideo({ seconds: 3 }) });
  await processing.processingIdle();
  await Video.updateOne({ _id: long._id }, { duration: 600 });
});
after(() => t.stop());

describe("views and watch time", () => {
  test("loading, reloading and a first report do not count", async () => {
    for (let i = 0; i < 3; i += 1) okBody(await request(app).get(`/api/videos/${video._id}`));
    // The first report only starts the clock: nothing can have passed yet.
    const first = okBody(await watch(fan, video._id, { position: 0, watched: 25 }));
    assert.equal(first.counted, false);
    assert.equal(await views(video._id), 0);
  });

  test("a view counts after real watching, once", async () => {
    await aged(video._id, 3);
    const done = okBody(await watch(fan, video._id, { position: 3, watched: 3 }));
    assert.equal(done.counted, true);
    assert.equal(done.views, 1);
    // Replaying, reloading and more reports add nothing.
    for (let i = 0; i < 4; i += 1) {
      await aged(video._id, 10);
      assert.equal(okBody(await watch(fan, video._id, { position: 1, watched: 10 })).counted, false);
    }
    assert.equal(await views(video._id), 1);
  });

  test("claiming more time than has passed is not believed", async () => {
    const before = (await Video.findById(video._id)).watchSeconds;
    // Ten reports claiming 30 seconds each, with no time between them.
    for (let i = 0; i < 10; i += 1) await watch(other, video._id, { position: 0, watched: 30 });
    const gained = (await Video.findById(video._id)).watchSeconds - before;
    assert.ok(gained <= 1, `credited ${gained} seconds`);
    assert.equal(await views(video._id), 1, "not enough real time for a second viewer's view");
  });

  test("reports sent at the same moment are credited once", async () => {
    const who = await t.signUp("Pia", "pia@example.com");
    okBody(await watch(who, video._id, { position: 0, watched: 0 }));
    await aged(video._id, 20);
    const before = (await ViewLog.findOne({ viewer: `u:${who.user._id}`, videoid: video._id })).watched;
    await Promise.all(Array.from({ length: 6 }, () => watch(who, video._id, { position: 5, watched: 20 })));
    const credited = (await ViewLog.findOne({ viewer: `u:${who.user._id}`, videoid: video._id })).watched - before;
    assert.ok(credited > 15 && credited <= 21, `credited ${credited}`);
  });

  test("a long video needs 30 seconds, visitors are counted once per address and browser", async () => {
    const visit = (agent) => request(app).post(`/api/videos/${long._id}/watch`).set("User-Agent", agent);
    okBody(await visit("browser-a").send({ position: 0, watched: 0 }));
    await aged(long._id, 20);
    assert.equal(okBody(await visit("browser-a").send({ position: 20, watched: 20 })).counted, false, "20 s is not enough");
    await aged(long._id, 20);
    assert.equal(okBody(await visit("browser-a").send({ position: 40, watched: 20 })).counted, true);
    await aged(long._id, 60);
    assert.equal(okBody(await visit("browser-a").send({ position: 90, watched: 30 })).counted, false);
    assert.equal(await views(long._id), 1);
  });

  test("the same person can add a view again the next day", async () => {
    await ViewLog.deleteMany({ videoid: video._id, viewer: `u:${fan.user._id}` }); // what expiry does
    okBody(await watch(fan, video._id, { position: 0, watched: 0 }));
    await aged(video._id, 3);
    assert.equal(okBody(await watch(fan, video._id, { position: 3, watched: 3 })).counted, true);
  });

  test("watch time is added up for the video and for the viewer", async () => {
    const total = (await Video.findById(video._id)).watchSeconds;
    assert.ok(total >= 3);
    const entry = await History.findOne({ viewer: fan.user._id, videoid: video._id });
    assert.ok(entry.watchSeconds >= 3);
    const mine = okBody(await creator.get(`/api/studio/videos/${video._id}`));
    assert.equal(mine.watchSeconds, total);
    assert.equal(okBody(await request(app).get(`/api/videos/${video._id}`)).watchSeconds, undefined, "others do not see it");
  });

  test("input is checked", async () => {
    failed(await watch(fan, video._id, { position: -1, watched: 1 }), 400);
    failed(await watch(fan, video._id, { position: 1, watched: 500 }), 400);
    failed(await watch(fan, video._id, { position: "x", watched: 1 }), 400);
  });
});

describe("resume", () => {
  test("a signed-in viewer is offered the place where they stopped", async () => {
    await History.updateOne({ viewer: fan.user._id, videoid: long._id }, { position: 123 }, { upsert: true });
    assert.equal(okBody(await fan.get(`/api/videos/${long._id}`)).resume, 123);
    assert.equal(okBody(await other.get(`/api/videos/${long._id}`)).resume, 0);
    assert.equal(okBody(await request(app).get(`/api/videos/${long._id}`)).resume, undefined);
  });

  test("not near the start or the end", async () => {
    await History.updateOne({ viewer: fan.user._id, videoid: long._id }, { position: 3 });
    assert.equal(okBody(await fan.get(`/api/videos/${long._id}`)).resume, 0);
    await History.updateOne({ viewer: fan.user._id, videoid: long._id }, { position: 598 });
    assert.equal(okBody(await fan.get(`/api/videos/${long._id}`)).resume, 0);
  });

  test("the position is saved by reports and shown in the history", async () => {
    okBody(await watch(other, long._id, { position: 77, watched: 0 }));
    const entries = okBody(await other.get("/api/history"));
    const entry = entries.find((e) => e.videoid._id === long._id);
    assert.equal(entry.position, 77);
    assert.equal(entry.videoid.duration, 600);
  });
});

describe("subtitles", () => {
  const upload = (who, id, body, name = "en.vtt", fields = { language: "en", label: "English" }) =>
    who.post(`/api/videos/${id}/captions`).field(fields).attach("file", Buffer.from(body), name);
  const VTT = "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nHello\n";

  test("the owner adds a WebVTT track and anyone who can watch reads it", async () => {
    const track = okBody(await upload(creator, video._id, VTT), 201);
    assert.deepEqual([track.language, track.label], ["en", "English"]);
    const shown = okBody(await request(app).get(`/api/videos/${video._id}`));
    assert.deepEqual(shown.captions.map((c) => c.label), ["English"]);
    const body = okBody(await request(app).get(`/api/videos/${video._id}/captions/${track._id}`));
    assert.match(body.vtt, /^WEBVTT/);
  });

  test("SRT is converted", async () => {
    const srt = "1\n00:00:01,000 --> 00:00:03,500\nBonjour\n\n2\n00:00:04,000 --> 00:00:05,000\nSalut\n";
    const track = okBody(await upload(creator, video._id, srt, "fr.srt", { language: "fr", label: "Français" }), 201);
    const { vtt } = okBody(await request(app).get(`/api/videos/${video._id}/captions/${track._id}`));
    assert.match(vtt, /^WEBVTT\n\n1\n00:00:01\.000 --> 00:00:03\.500\nBonjour/);
  });

  test("only the owner manages them, and only subtitle files are accepted", async () => {
    failed(await upload(fan, video._id, VTT), 404);
    failed(await upload(creator, video._id, "just some text", "notes.vtt"), 415);
    failed(await upload(creator, video._id, VTT, "en.vtt", { language: "English" }), 400);
    failed(await upload(creator, video._id, `WEBVTT\n\n${"x".repeat(310 * 1024)}`), 413);
    const [first] = okBody(await request(app).get(`/api/videos/${video._id}/captions`));
    failed(await fan.delete(`/api/videos/${video._id}/captions/${first._id}`), 404);
    okBody(await creator.delete(`/api/videos/${video._id}/captions/${first._id}`));
    failed(await creator.delete(`/api/videos/${video._id}/captions/${first._id}`), 404);
  });

  test("they follow the video's visibility and go with it when it is deleted", async () => {
    const Caption = (await import("../models/Caption.js")).default;
    const secret = await uploadVideo(creator, { videotitle: "Hidden", visibility: "private" });
    await processing.processingIdle();
    const track = okBody(await upload(creator, secret._id, VTT), 201);
    failed(await request(app).get(`/api/videos/${secret._id}/captions/${track._id}`), 404);
    okBody(await creator.get(`/api/videos/${secret._id}/captions/${track._id}`));
    okBody(await creator.delete(`/api/videos/${secret._id}`));
    assert.equal(await Caption.countDocuments({ videoid: secret._id }), 0);
  });
});

describe("subscriptions", () => {
  test("subscribe, count, and unsubscribe", async () => {
    const channel = creator.user._id;
    assert.deepEqual(okBody(await request(app).get(`/api/subscriptions/${channel}`)), { subscribed: false, subscribers: 0 });
    assert.deepEqual(okBody(await fan.put(`/api/subscriptions/${channel}`)), { subscribed: true, subscribers: 1 });
    assert.deepEqual(okBody(await fan.put(`/api/subscriptions/${channel}`)), { subscribed: true, subscribers: 1 }, "twice is the same");
    okBody(await other.put(`/api/subscriptions/${channel}`));
    assert.equal(okBody(await fan.get(`/api/subscriptions/${channel}`)).subscribed, true);
    assert.equal(okBody(await request(app).get(`/api/videos/${video._id}`)).channel.subscribers, 2);
    assert.deepEqual(okBody(await fan.delete(`/api/subscriptions/${channel}`)), { subscribed: false, subscribers: 1 });
    assert.deepEqual(okBody(await fan.delete(`/api/subscriptions/${channel}`)), { subscribed: false, subscribers: 1 }, "twice is the same");
    assert.equal((await users.findById(channel)).subscriberCount, 1);
  });

  test("rules", async () => {
    failed(await creator.put(`/api/subscriptions/${creator.user._id}`), 400);
    failed(await request(app).put(`/api/subscriptions/${creator.user._id}`), 401);
    failed(await fan.put(`/api/subscriptions/${other.user._id}`), 404, undefined); // no channel yet
  });
});

describe("related videos", () => {
  test("tags, similar titles and what the viewer watches decide the order", async () => {
    const make = async (videotitle, details = {}) => {
      const made = await uploadVideo(creator, { videotitle, ...details });
      await processing.processingIdle();
      return made._id;
    };
    const base = await make("Learn guitar chords fast", { tags: ["guitar", "chords"], category: "education" });
    const sameTags = await make("Evening practice", { tags: ["Guitar"], category: "other" });
    const sameWords = await make("Guitar chords for beginners", { category: "other" });
    const unrelated = await make("Cooking pasta", { category: "other" });
    const liked = await make("Another cooking video", { category: "other" });

    const order = async (who) => okBody(await (who ?? request(app)).get(`/api/videos/${base}/related?limit=10`)).items.map((v) => v._id);
    const ranked = await order();
    assert.ok(ranked.indexOf(sameTags) < ranked.indexOf(sameWords), "a shared tag outweighs a shared word");
    assert.ok(ranked.indexOf(sameWords) < ranked.indexOf(unrelated), "similar titles beat unrelated ones");

    // A viewer who already watched a video is shown it later.
    await History.create({ viewer: other.user._id, videoid: sameTags });
    const forOther = await order(other);
    assert.ok(forOther.indexOf(sameTags) > 0, "already watched goes down");
    assert.ok(!forOther.includes(base), "never the video itself");
    assert.ok(liked);
  });
});
