import test, { after, before, describe } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import request from "supertest";
import { failed, okBody, sampleVideo, startTestApp, uploadVideo } from "./helpers.js";

let t, app, Video, VideoDaily, Like, Subscription, Comment, CommentReport, processing, watching;
let cleo, ann, bob, eve, clip, talk, draft;

const DAY = 24 * 60 * 60 * 1000;
const today = new Date();
const midday = (daysAgo) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate(), 12) - daysAgo * DAY);
/** "2026-12-18" for a day some days ago (UTC), as the report names its days. */
const key = (daysAgo) => midday(daysAgo).toISOString().slice(0, 10);
const stats = async (query = "") => okBody(await cleo.get(`/api/studio/analytics${query}`));
const day = (report, date) => report.days.find((d) => d.date === date);

/** A viewer who watches for `seconds`, as the player would report it: a start, then the time passed. */
async function watchFor(video, who, seconds, { now, source } = {}) {
  const common = { video: await Video.findById(video._id).lean(), user: { _id: who }, key: `u:${who}`, source };
  await watching.trackWatch({ ...common, position: 0, watched: 0, now: new Date(+now - seconds * 1000) });
  return watching.trackWatch({ ...common, position: seconds, watched: seconds, now });
}

before(async () => {
  t = await startTestApp();
  ({ app } = t);
  Video = (await import("../models/Video.js")).default;
  VideoDaily = (await import("../models/VideoDaily.js")).default;
  Like = (await import("../models/like.js")).default;
  Subscription = (await import("../models/Subscription.js")).default;
  Comment = (await import("../models/Comment.js")).default;
  CommentReport = (await import("../models/CommentReport.js")).default;
  processing = await import("../services/processing.js");
  watching = await import("../services/watch.js");
  cleo = await t.signUp("Cleo", "cleo@example.com");
  ann = await t.signUp("Ann", "ann@example.com");
  bob = await t.signUp("Bob", "bob@example.com");
  eve = await t.signUp("Eve", "eve@example.com");
  okBody(await cleo.patch("/api/users/me").send({ channelname: "Cleo Makes", description: "Tutorials" }));
  clip = await uploadVideo(cleo, { videotitle: "Clip" }, { buffer: sampleVideo({ seconds: 4 }) });
  talk = await uploadVideo(cleo, { videotitle: "Talk" }, { buffer: sampleVideo({ seconds: 4 }) });
  draft = await uploadVideo(cleo, { videotitle: "Draft", publish: false });
  await processing.processingIdle();
});
after(() => t.stop());

describe("channel page facts", () => {
  test("video count, total views and the tabs that have content", async () => {
    await Video.updateOne({ _id: clip._id }, { views: 10 });
    await Video.updateOne({ _id: talk._id }, { views: 5 });
    await Video.updateOne({ _id: draft._id }, { views: 99 });
    const channel = okBody(await request(app).get(`/api/users/${cleo.user._id}`));
    assert.equal(channel.videoCount, 2, "the draft is not listed");
    assert.equal(channel.totalViews, 15);
    assert.deepEqual(channel.tabs, { videos: true, shorts: false, live: false, playlists: false, community: false });
    assert.equal(channel.email, undefined);
    const empty = okBody(await request(app).get(`/api/users/${ann.user._id}`));
    assert.equal(empty.videoCount, 0);
    assert.equal(empty.tabs.videos, false);
  });

  test("the owner sees their own draft in the numbers on the channel", async () => {
    // A signed-in owner still sees only what is listed: a draft is for Studio.
    assert.equal(okBody(await cleo.get(`/api/users/${cleo.user._id}`)).videoCount, 2);
  });

  test("banner: upload, show, replace, remove", async () => {
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]);
    const send = (who, buffer) => who.post("/api/users/me/banner").attach("image", buffer, { filename: "b.png", contentType: "image/png" });
    failed(await request(app).post("/api/users/me/banner"), 401);
    failed(await send(cleo, Buffer.from("not an image")), 415);
    const first = okBody(await send(cleo, png)).banner;
    assert.match(first, /^\/uploads\/banners\/.+\.png$/);
    assert.equal(okBody(await request(app).get(`/api/users/${cleo.user._id}`)).banner, first);
    assert.equal((await request(app).get(first)).status, 200);
    const second = okBody(await send(cleo, png)).banner;
    assert.notEqual(second, first);
    assert.equal((await request(app).get(first)).status, 404, "the old picture is deleted");
    assert.equal(okBody(await cleo.delete("/api/users/me/banner")).banner, undefined);
    assert.equal((await request(app).get(second)).status, 404);
    failed(await send(cleo, Buffer.alloc(6 * 1024 * 1024, 1)), 413);
  });
});

describe("analytics come from what was recorded", () => {
  test("a real report through the API is recorded with its source", async () => {
    failed(await ann.post(`/api/videos/${clip._id}/watch`).send({ position: 0, watched: 0, source: "telepathy" }), 400);
    okBody(await ann.post(`/api/videos/${clip._id}/watch`).send({ position: 0, watched: 0, source: "search" }));
    await (await import("../models/ViewLog.js")).default.updateMany({}, { lastPingAt: new Date(Date.now() - 3000) });
    assert.equal(okBody(await ann.post(`/api/videos/${clip._id}/watch`).send({ position: 3, watched: 3, source: "search" })).counted, true);
    const today = await VideoDaily.findOne({ videoid: clip._id });
    assert.equal(today.views, 1);
    assert.equal(today.sources.search, 1);
    assert.equal(today.sources.home, 0);
    assert.ok(today.watchSeconds > 2 && today.watchSeconds <= 3.5);
    assert.equal(String(today.owner), cleo.user._id);
    await VideoDaily.deleteMany({});
    await Video.updateOne({ _id: clip._id }, { views: 0, watchSeconds: 0 });
    await (await import("../models/ViewLog.js")).default.deleteMany({});
  });

  test("days, totals, sources and the comparison with the period before", async () => {
    // Two days ago: Ann and Bob watch the clip (3 s each), from search and from home.
    await watchFor(clip, ann.user._id, 3, { now: midday(2), source: "search" });
    await watchFor(clip, bob.user._id, 2, { now: midday(2), source: "home" });
    // Today: Ann watches the talk.
    await watchFor(talk, ann.user._id, 3, { now: midday(0), source: "related" });
    // Eight days ago, before a 7 day window starts, Eve watched the clip again.
    await watchFor(clip, eve.user._id, 2, { now: midday(8), source: "direct" });

    const week = await stats("?range=7");
    // Counting starts from the clip's first view each day for each person.
    assert.equal(week.days.length, 7);
    assert.equal(week.to, key(0));
    assert.equal(week.from, key(6));
    assert.equal(day(week, key(2)).views, 2);
    assert.equal(day(week, key(2)).watchSeconds, 5);
    assert.equal(day(week, key(0)).views, 1);
    assert.equal(day(week, key(1)).views, 0);
    assert.equal(week.totals.views, 3);
    assert.equal(week.totals.watchSeconds, 8);
    assert.equal(week.totals.averageViewDuration, 3, "8 s over 3 views, rounded");
    assert.deepEqual({ ...week.sources, direct: week.sources.direct }, { home: 1, search: 1, subscriptions: 0, related: 1, channel: 0, library: 0, external: 0, direct: 0 });
    assert.deepEqual(week.topVideos.map((v) => [v.videotitle, v.periodViews]), [["Clip", 2], ["Talk", 1]]);
    assert.equal(week.previous.views, 1, "the eighth day back belongs to the period before");
    assert.equal(week.recordedSince, key(8));

    const long = await stats("?range=28");
    assert.equal(long.totals.views, 4);
    assert.equal(long.previous.views, 0);
    assert.equal(long.channel.published, 2);
    assert.equal(long.channel.draft, 1);
    assert.equal(long.channel.all, 3);
  });

  test("one video's numbers; other people's videos are off limits", async () => {
    const one = await stats(`?range=7&videoId=${talk._id}`);
    assert.equal(one.totals.views, 1);
    assert.equal(one.channel, undefined);
    failed(await ann.get(`/api/studio/analytics?videoId=${talk._id}`), 404);
    failed(await cleo.get("/api/studio/analytics?videoId=6b2a044fea99daae237f5728"), 404);
    failed(await cleo.get("/api/studio/analytics?range=10"), 400);
    failed(await request(app).get("/api/studio/analytics"), 401);
  });

  test("subscribers, likes and comments are counted from their own records", async () => {
    okBody(await ann.put(`/api/subscriptions/${cleo.user._id}`));
    okBody(await bob.put(`/api/subscriptions/${cleo.user._id}`));
    await Subscription.collection.updateOne({ subscriber: new mongoose.Types.ObjectId(bob.user._id) }, { $set: { createdAt: midday(3) } });
    okBody(await ann.post(`/api/reactions/${clip._id}/like`));
    okBody(await bob.post(`/api/reactions/${clip._id}/like`));
    await Like.collection.updateOne({ viewer: new mongoose.Types.ObjectId(bob.user._id) }, { $set: { createdAt: midday(3) } });
    okBody(await ann.post("/api/comments").send({ videoId: clip._id, text: "Nice" }), 201);
    okBody(await cleo.post("/api/comments").send({ videoId: clip._id, text: "Thanks" }), 201);

    // The window ends on the real day of the test; look back far enough to include the backdated ones.
    const daysBack = Math.ceil((Date.now() - midday(3)) / DAY) + 1;
    const range = [7, 28, 90, 365].find((n) => n >= daysBack);
    const report = await stats(`?range=${range}`);
    assert.equal(report.totals.newSubscribers, 2);
    assert.equal(day(report, key(3)).newSubscribers, 1);
    assert.equal(report.totals.likes, 2);
    assert.equal(report.totals.comments, 1, "the creator's own reply is not engagement");
    assert.equal(report.channel.subscribers, 2);
    assert.equal(typeof report.totals.likesPer100Views, "number");
  });

  test("activity: who did what, newest first", async () => {
    const list = okBody(await cleo.get("/api/studio/activity?limit=10"));
    assert.deepEqual(new Set(list.map((a) => a.type)), new Set(["subscriber", "like", "comment"]));
    assert.ok(list.every((a, i) => i === 0 || list[i - 1].at >= a.at));
    const comment = list.find((a) => a.type === "comment");
    assert.equal(comment.actor.name, "Ann");
    assert.equal(comment.video.title, "Clip");
    assert.equal(comment.text, "Nice");
    assert.equal(okBody(await eve.get("/api/studio/activity")).length, 0);
    failed(await request(app).get("/api/studio/activity"), 401);
  });
});

describe("comment moderation", () => {
  let target;

  test("all comments on my videos, search, paging", async () => {
    okBody(await bob.post("/api/comments").send({ videoId: talk._id, text: "Spam link here" }), 201);
    okBody(await eve.post("/api/comments").send({ videoId: clip._id, text: "Something rude" }), 201);
    const all = okBody(await cleo.get("/api/studio/comments"));
    assert.equal(all.items.length, 4);
    assert.equal(all.items[0].video.title, "Clip");
    assert.equal(all.items[0].reports.count, 0);
    assert.equal(okBody(await cleo.get("/api/studio/comments?q=spam")).items.length, 1);
    assert.equal(okBody(await cleo.get("/api/studio/comments?q=(")).items.length, 0, "search text is not a pattern");
    const first = okBody(await cleo.get("/api/studio/comments?limit=3"));
    assert.equal(first.hasMore, true);
    assert.equal(okBody(await ann.get("/api/studio/comments")).items.length, 0, "only comments on your own videos");
    target = all.items.find((c) => c.text === "Something rude");
  });

  test("reported comments, and keeping or removing them", async () => {
    okBody(await ann.post(`/api/comments/${target._id}/report`).send({ reason: "harassment" }));
    okBody(await bob.post(`/api/comments/${target._id}/report`).send({ reason: "spam" }));
    const reported = okBody(await cleo.get("/api/studio/comments?filter=reported")).items;
    assert.equal(reported.length, 1);
    assert.equal(reported[0].reports.count, 2);
    assert.deepEqual(reported[0].reports.reasons.sort(), ["harassment", "spam"]);

    failed(await ann.post(`/api/studio/comments/${target._id}/dismiss-reports`), 404);
    assert.equal(okBody(await cleo.post(`/api/studio/comments/${target._id}/dismiss-reports`)).dismissed, 2);
    assert.equal(okBody(await cleo.get("/api/studio/comments?filter=reported")).items.length, 0);
    assert.equal((await Comment.findById(target._id)).text, "Something rude", "dismissing keeps the comment");

    okBody(await ann.post(`/api/comments/${target._id}/report`).send({ reason: "hate" }));
    assert.equal(okBody(await cleo.get("/api/studio/comments?filter=reported")).items.length, 1, "a new report reopens it");
    okBody(await cleo.delete(`/api/comments/${target._id}`));
    assert.equal(okBody(await cleo.get("/api/studio/comments?filter=reported")).items.length, 0);
    assert.equal(await CommentReport.countDocuments({ commentid: target._id }), 0);
  });
});

describe("cleaning up", () => {
  test("deleting a video removes its daily records", async () => {
    assert.ok((await VideoDaily.countDocuments({ videoid: talk._id })) > 0);
    okBody(await cleo.delete(`/api/videos/${talk._id}`));
    assert.equal(await VideoDaily.countDocuments({ videoid: talk._id }), 0);
    assert.equal((await stats("?range=7")).totals.views, 2);
  });
});
