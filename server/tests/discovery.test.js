import test, { after, before, describe } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { failed, okBody, startTestApp, uploadVideo } from "./helpers.js";

let t, app, Video, users, Report, PlaylistItem;
let viewer, other, admin, creator;
const MISSING = "0123456789abcdef01234567";
const DAY = 24 * 60 * 60 * 1000;
const byTitle = {};

const get = async (url, who) => okBody(await (who ? who.get(url) : request(app).get(url)));
const titles = (page) => page.items.map((v) => v.videotitle);

before(async () => {
  t = await startTestApp();
  ({ app } = t);
  Video = (await import("../models/Video.js")).default;
  users = (await import("../models/Auth.js")).default;
  Report = (await import("../models/Report.js")).default;
  PlaylistItem = (await import("../models/PlaylistItem.js")).default;

  creator = await t.signUp("Cara", "cara@example.com");
  viewer = await t.signUp("Vik", "vik@example.com");
  other = await t.signUp("Oli", "oli@example.com");
  admin = await t.signUp("Adi", "adi@example.com");
  await users.updateOne({ _id: admin.user._id }, { role: "admin" });
  okBody(await creator.patch("/api/users/me").send({ channelname: "Cara Studio" }));

  const seed = async (videotitle, category, daysAgo, views, uploader = creator.user._id) => {
    const at = new Date(Date.now() - daysAgo * DAY);
    const row = await Video.create({ videotitle, category, views, uploader, userId: uploader, videochanel: "Cara Studio" });
    await Video.collection.updateOne({ _id: row._id }, { $set: { createdAt: at } });
    byTitle[videotitle] = String(row._id);
  };
  await seed("old hit", "music", 60, 5000);
  await seed("fresh buzz", "gaming", 0.1, 100);
  await seed("lesson one", "education", 3, 10);
  await seed("lesson two", "education", 2, 1);
  await seed("newest", "travel", 0.01, 0, other.user._id);
});
after(() => t.stop());

describe("feeds", () => {
  test("recent, popular and trending order differently", async () => {
    assert.deepEqual(titles(await get("/api/videos")), ["newest", "fresh buzz", "lesson two", "lesson one", "old hit"]);
    assert.equal(titles(await get("/api/videos?sort=popular"))[0], "old hit");
    assert.equal(titles(await get("/api/videos?sort=trending"))[0], "fresh buzz");
  });

  test("category filter, including an empty category", async () => {
    assert.deepEqual(titles(await get("/api/videos?category=education")), ["lesson two", "lesson one"]);
    const none = await get("/api/videos?category=news");
    assert.deepEqual([none.items.length, none.total, none.hasMore], [0, 0, false]);
    failed(await request(app).get("/api/videos?category=nonsense"), 400, "VALIDATION_ERROR");
    failed(await request(app).get("/api/videos?limit=500"), 400, "VALIDATION_ERROR");
    failed(await request(app).get("/api/videos?sort=random"), 400, "VALIDATION_ERROR");
  });

  test("pages do not repeat, even when a video is uploaded while scrolling", async () => {
    const first = await get("/api/videos?limit=2");
    assert.equal(first.hasMore, true);
    const late = await Video.create({ videotitle: "uploaded meanwhile", category: "news" });
    const rest = [];
    for (let page = 2, more = true; more; page += 1) {
      const next = await get(`/api/videos?limit=2&page=${page}&before=${first.before}`);
      rest.push(...titles(next));
      more = next.hasMore;
    }
    const all = [...titles(first), ...rest];
    assert.equal(all.length, 5);
    assert.equal(new Set(all).size, 5);
    await late.deleteOne();
  });

  test("cards carry channel details without private fields", async () => {
    const [card] = (await get("/api/videos?category=music")).items;
    assert.deepEqual(card.channel, { _id: creator.user._id, name: "Cara Studio", verified: false, subscribers: 0 });
    assert.equal(card.userId, undefined);
    assert.doesNotMatch(JSON.stringify(card), /@example\.com|passwordHash/);
  });

  test("recommendations follow what was watched and liked", async () => {
    okBody(await viewer.post(`/api/history/${byTitle["lesson one"]}`));
    // Watched to the end: that is what pushes a video down. (Opening it alone is a smaller step.)
    await (await import("../models/history.js")).default.updateMany({}, { watchSeconds: 600 });
    const feed = titles(await get("/api/videos?sort=recommended", viewer));
    assert.equal(feed[0], "lesson two", "same category and channel as the watched video");
    assert.equal(feed.at(-1), "lesson one", "already watched goes last");
    // Visitors get the trending order instead.
    assert.equal(titles(await get("/api/videos?sort=recommended"))[0], "fresh buzz");
    failed(await request(app).get("/api/videos?sort=recommended").set("Authorization", "Bearer junk"), 401);
  });

  test("recently watched is newest first and can be limited", async () => {
    okBody(await viewer.post(`/api/history/${byTitle["old hit"]}`));
    const rows = await get("/api/history?limit=1", viewer);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].videoid.videotitle, "old hit");
    assert.equal(rows[0].videoid.channel.name, "Cara Studio");
  });

  test("related videos prefer the same category and leave out the video itself", async () => {
    const related = titles(await get(`/api/videos/${byTitle["lesson one"]}/related`));
    assert.equal(related[0], "lesson two");
    assert.ok(!related.includes("lesson one"));
    failed(await request(app).get(`/api/videos/${MISSING}/related`), 404);
  });

  test("uploads keep their category, and the server measures the length", async () => {
    const saved = await uploadVideo(creator, { videotitle: "with category", category: "science" });
    assert.deepEqual([saved.category, saved.duration], ["science", 1]);
    failed(await creator.post("/api/uploads").send({ fileName: "a.mp4", size: 1, videotitle: "x", category: "nonsense" }), 400);
    await (await import("../services/processing.js")).processingIdle();
    await Video.deleteOne({ _id: saved._id });
  });

  test("only an administrator can mark a channel verified", async () => {
    const url = `/api/users/${creator.user._id}/verified`;
    failed(await creator.patch(url).send({ verified: true }), 403);
    okBody(await creator.patch("/api/users/me").send({ verified: true })); // ignored by the profile route
    assert.equal((await get("/api/videos?category=music")).items[0].channel.verified, false);
    okBody(await admin.patch(url).send({ verified: true }));
    assert.equal((await get("/api/videos?category=music")).items[0].channel.verified, true);
    assert.equal(okBody(await request(app).get(`/api/users/${creator.user._id}`)).verified, true);
  });
});

describe("playlists", () => {
  test("create, add once, list, remove and delete; private to the owner", async () => {
    failed(await request(app).get("/api/playlists"), 401);
    failed(await viewer.post("/api/playlists").send({ title: "  " }), 400);
    const list = okBody(await viewer.post("/api/playlists").send({ title: "Study" }), 201);
    const video = byTitle["lesson one"];

    okBody(await viewer.put(`/api/playlists/${list._id}/videos/${video}`));
    okBody(await viewer.put(`/api/playlists/${list._id}/videos/${video}`));
    assert.equal(await PlaylistItem.countDocuments({ playlist: list._id }), 1);
    const [mine] = await get(`/api/playlists?videoId=${video}`, viewer);
    assert.deepEqual([mine.title, mine.count, mine.contains], ["Study", 1, true]);
    assert.equal((await get(`/api/playlists/${list._id}/videos`, viewer))[0].videoid.videotitle, "lesson one");
    failed(await viewer.put(`/api/playlists/${list._id}/videos/${MISSING}`), 404);

    for (const url of [`/api/playlists/${list._id}`, `/api/playlists/${list._id}/videos`]) failed(await other.get(url), 404);
    failed(await other.put(`/api/playlists/${list._id}/videos/${video}`), 404);
    failed(await other.delete(`/api/playlists/${list._id}`), 404);
    assert.deepEqual(await get("/api/playlists", other), []);

    okBody(await viewer.delete(`/api/playlists/${list._id}/videos/${video}`));
    assert.equal((await get("/api/playlists", viewer))[0].count, 0);
    okBody(await viewer.put(`/api/playlists/${list._id}/videos/${video}`));
    okBody(await viewer.delete(`/api/playlists/${list._id}`));
    assert.equal(await PlaylistItem.countDocuments({ playlist: list._id }), 0);
  });
});

describe("reports", () => {
  test("one report per person and video, signed-in only", async () => {
    const url = `/api/reports/videos/${byTitle["old hit"]}`;
    failed(await request(app).post(url).send({ reason: "spam" }), 401);
    failed(await viewer.post(url).send({ reason: "because" }), 400);
    failed(await viewer.post(`/api/reports/videos/${MISSING}`).send({ reason: "spam" }), 404);
    okBody(await viewer.post(url).send({ reason: "spam" }));
    okBody(await viewer.post(url).send({ reason: "copyright", details: "my song" }));
    const rows = await Report.find().lean();
    assert.equal(rows.length, 1);
    assert.deepEqual([rows[0].reason, rows[0].details, rows[0].status], ["copyright", "my song", "open"]);
  });
});
