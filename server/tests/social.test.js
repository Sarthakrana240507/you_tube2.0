import test, { after, before, describe } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import mongoose from "mongoose";
import request from "supertest";
import { io as connect } from "socket.io-client";
import { failed, okBody, startTestApp, uploadVideo } from "./helpers.js";

let t, app, Comment, Notification, Video, processing, notifications, users;
let creator, ann, bob, cy, video;

const comment = (who, body) => who.post("/api/comments").send({ videoId: video._id, ...body });
const list = async (who, query = "") => okBody(await (who ?? request(app)).get(`/api/comments/${video._id}${query}`));
const mine = async (who, query = "") => okBody(await who.get(`/api/notifications${query}`));
const settle = () => new Promise((resolve) => setTimeout(resolve, 150)); // notifications are sent without waiting

before(async () => {
  t = await startTestApp();
  ({ app } = t);
  Comment = (await import("../models/Comment.js")).default;
  Notification = (await import("../models/Notification.js")).default;
  Video = (await import("../models/Video.js")).default;
  users = (await import("../models/Auth.js")).default;
  processing = await import("../services/processing.js");
  notifications = await import("../services/notifications.js");
  creator = await t.signUp("Cleo", "cleo@example.com");
  ann = await t.signUp("Ann", "ann@example.com");
  bob = await t.signUp("Bob", "bob@example.com");
  cy = await t.signUp("Cy", "cy@example.com");
  okBody(await creator.patch("/api/users/me").send({ channelname: "Cleo Makes" }));
  video = await uploadVideo(creator, { videotitle: "Social clip" });
  await processing.processingIdle();
});
after(() => t.stop());

describe("video reactions", () => {
  test("one reaction at a time, removable, counts from the records", async () => {
    const react = (who, kind) => who.post(`/api/reactions/${video._id}/${kind}`);
    assert.deepEqual(okBody(await react(ann, "like")), { likes: 1, dislikes: 0, liked: true, disliked: false });
    assert.deepEqual(okBody(await react(ann, "like")), { likes: 0, dislikes: 0, liked: false, disliked: false }, "liking again removes it");
    okBody(await react(ann, "like"));
    assert.deepEqual(okBody(await react(ann, "dislike")), { likes: 0, dislikes: 1, liked: false, disliked: true }, "never both");
    okBody(await react(bob, "like"));
    assert.equal(okBody(await request(app).get(`/api/videos/${video._id}`)).Like, 1);
    assert.deepEqual(okBody(await bob.get(`/api/reactions/${video._id}`)), { liked: true, disliked: false });
    // Two requests at once from one person still leave one reaction.
    await Promise.all(Array.from({ length: 5 }, () => react(cy, "like")));
    const counts = okBody(await request(app).get(`/api/videos/${video._id}`));
    assert.ok(counts.Like >= 1 && counts.Like <= 2);
    const Like = (await import("../models/like.js")).default;
    assert.ok((await Like.countDocuments({ viewer: cy.user._id, videoid: video._id })) <= 1);
    okBody(await react(cy, "dislike"));
    okBody(await react(cy, "dislike"));
  });

  test("a like tells the creator once", async () => {
    await settle();
    const likes = (await mine(creator)).items.filter((n) => n.type === "like");
    assert.deepEqual(likes.map((n) => n.actor.name).sort(), ["Ann", "Bob", "Cy"], "once each, however often they pressed");
    assert.ok(likes.every((n) => n.video.title === "Social clip"));
  });
});

describe("comment threads", () => {
  let first, second, reply, deep;

  test("top-level comments, sorted, with a total", async () => {
    first = okBody(await comment(ann, { text: "First comment" }), 201);
    second = okBody(await comment(bob, { text: "Second comment" }), 201);
    assert.equal(first.isCreator, false);
    assert.equal(first.replyCount, 0);
    assert.deepEqual((await list(null, "?sort=newest")).items.map((c) => c.text), ["Second comment", "First comment"]);
    okBody(await cy.post(`/api/comments/${first._id}/like`));
    const top = await list(null, "?sort=top");
    assert.deepEqual(top.items.map((c) => c.text), ["First comment", "Second comment"], "most liked first");
    assert.equal(top.total, 2);
  });

  test("replies nest, are counted and are loaded separately", async () => {
    reply = okBody(await comment(bob, { text: "A reply", parentId: first._id }), 201);
    assert.equal(reply.parentId, first._id);
    deep = okBody(await comment(ann, { text: "Reply to the reply", parentId: reply._id }), 201);
    assert.equal(deep.depth, 2);
    const top = await list();
    assert.equal(top.items.find((c) => c._id === first._id).replyCount, 1);
    assert.equal(top.total, 4, "the total includes replies");
    assert.ok(!top.items.some((c) => c.parentId), "replies are not in the top-level list");
    const children = okBody(await request(app).get(`/api/comments/${first._id}/replies`));
    assert.deepEqual(children.items.map((c) => c.text), ["A reply"]);
    assert.equal(children.items[0].replyCount, 1);
    failed(await comment(ann, { text: "Lost", parentId: "6b2a044fea99daae237f5728" }), 404);
  });

  test("a thread cannot grow deeper than the limit", async () => {
    let parent = deep;
    for (const text of ["Level four", "Level five"]) parent = okBody(await comment(cy, { text, parentId: parent._id }), 201);
    assert.equal(parent.depth, 3, "deeper replies join the deepest level");
    const siblings = okBody(await request(app).get(`/api/comments/${deep._id}/replies`));
    assert.equal(siblings.items.length, 2);
  });

  test("a viewer sees their own vote; the creator is marked", async () => {
    const seen = await list(cy);
    assert.equal(seen.items.find((c) => c._id === first._id).myVote, "like");
    assert.equal((await list(ann)).items.find((c) => c._id === first._id).myVote, null);
    const byCreator = okBody(await comment(creator, { text: "From the creator" }), 201);
    assert.equal(byCreator.isCreator, true);
    okBody(await creator.delete(`/api/comments/${byCreator._id}`));
  });

  test("pages and 'load more'", async () => {
    for (let i = 1; i <= 5; i += 1) okBody(await comment(cy, { text: `Extra ${i}` }), 201);
    const one = await list(null, "?sort=newest&limit=3");
    assert.equal(one.items.length, 3);
    assert.equal(one.hasMore, true);
    // A comment added while reading does not shift the next page.
    okBody(await comment(ann, { text: "Arrived meanwhile" }), 201);
    const two = okBody(await request(app).get(`/api/comments/${video._id}?sort=newest&limit=3&page=2&before=${one.before}`));
    const seen = [...one.items, ...two.items].map((c) => c._id);
    assert.equal(new Set(seen).size, seen.length);
    assert.ok(!two.items.some((c) => c.text === "Arrived meanwhile"));
  });

  test("editing marks the comment; only the author may edit", async () => {
    const edited = okBody(await ann.patch(`/api/comments/${first._id}`).send({ text: "First, edited" }));
    assert.ok(edited.editedAt);
    failed(await bob.patch(`/api/comments/${first._id}`).send({ text: "no" }), 403);
  });

  test("deleting a comment removes its replies and updates the count", async () => {
    const lone = okBody(await comment(bob, { text: "Parent" }), 201);
    const child = okBody(await comment(ann, { text: "Child", parentId: lone._id }), 201);
    okBody(await comment(cy, { text: "Grandchild", parentId: child._id }), 201);
    assert.equal(okBody(await ann.delete(`/api/comments/${child._id}`)).removedCount, 2);
    assert.equal((await Comment.findById(lone._id)).replyCount, 0);
    assert.equal(okBody(await bob.delete(`/api/comments/${lone._id}`)).removedCount, 1);
    failed(await cy.delete(`/api/comments/${first._id}`), 403);
  });
});

describe("creator moderation", () => {
  let target;

  test("only the owner pins, one at a time, top-level only", async () => {
    const top = (await list(null, "?sort=newest")).items;
    target = top.find((c) => c.text === "Second comment");
    const older = top.find((c) => c.text === "First, edited");
    failed(await bob.put(`/api/comments/${target._id}/pin`), 403);
    okBody(await creator.put(`/api/comments/${target._id}/pin`));
    okBody(await creator.put(`/api/comments/${older._id}/pin`));
    const pinned = (await list(null, "?sort=newest")).items.filter((c) => c.pinned);
    assert.deepEqual(pinned.map((c) => c.text), ["First, edited"], "pinning another unpins the first");
    assert.equal((await list(null, "?sort=newest")).items[0].text, "First, edited", "pinned comes first in every order");
    assert.equal((await list(null, "?sort=top")).items[0].text, "First, edited");
    const reply = okBody(await request(app).get(`/api/comments/${older._id}/replies`)).items[0];
    failed(await creator.put(`/api/comments/${reply._id}/pin`), 400);
    okBody(await creator.delete(`/api/comments/${older._id}/pin`));
  });

  test("the owner removes any comment", async () => {
    const spam = okBody(await comment(cy, { text: "Buy my stuff" }), 201);
    okBody(await creator.delete(`/api/comments/${spam._id}`));
    failed(await bob.delete(`/api/comments/${spam._id}`), 404);
  });

  test("hiding a person removes their comments and stops new ones", async () => {
    const before = (await list()).total;
    const theirs = await Comment.countDocuments({ videoId: video._id, userId: cy.user._id });
    assert.ok(theirs > 0);
    okBody(await creator.put(`/api/community/hidden/${cy.user._id}`));
    const after = await list();
    assert.ok(!after.items.some((c) => c.userId._id === cy.user._id));
    assert.equal(after.total, before - theirs);
    failed(await comment(cy, { text: "Let me in" }), 403, "BLOCKED");
    failed(await creator.put(`/api/community/hidden/${creator.user._id}`), 400);
    assert.deepEqual(okBody(await creator.get("/api/community")).blocked.map((p) => p.name), ["Cy"]);
    okBody(await creator.delete(`/api/community/hidden/${cy.user._id}`));
    okBody(await comment(cy, { text: "Back again" }), 201);
  });
});

describe("reporting and comment settings", () => {
  test("a comment can be reported once per person, not your own", async () => {
    const target = (await list(null, "?sort=newest")).items.find((c) => c.text === "Second comment");
    const CommentReport = (await import("../models/CommentReport.js")).default;
    okBody(await ann.post(`/api/comments/${target._id}/report`).send({ reason: "spam" }));
    okBody(await ann.post(`/api/comments/${target._id}/report`).send({ reason: "harassment", details: "again" }));
    assert.equal(await CommentReport.countDocuments({ commentid: target._id }), 1);
    assert.equal((await CommentReport.findOne({ commentid: target._id })).reason, "harassment");
    failed(await bob.post(`/api/comments/${target._id}/report`).send({ reason: "spam" }), 400);
    failed(await ann.post(`/api/comments/${target._id}/report`).send({ reason: "nonsense" }), 400);
    failed(await request(app).post(`/api/comments/${target._id}/report`).send({ reason: "spam" }), 401);
  });

  test("new videos follow the channel's comment setting; one video can differ", async () => {
    assert.equal(okBody(await creator.get("/api/community")).commentsOnByDefault, true);
    okBody(await creator.patch("/api/community").send({ commentsOnByDefault: false }));
    const quiet = await uploadVideo(creator, { videotitle: "Quiet one" });
    await processing.processingIdle();
    assert.equal(okBody(await creator.get(`/api/studio/videos/${quiet._id}`)).commentsEnabled, false);
    failed(await ann.post("/api/comments").send({ videoId: quiet._id, text: "Hello" }), 403, "COMMENTS_OFF");
    const chosen = await uploadVideo(creator, { videotitle: "Talkative", commentsEnabled: true });
    await processing.processingIdle();
    assert.equal(okBody(await creator.get(`/api/studio/videos/${chosen._id}`)).commentsEnabled, true);
    okBody(await creator.patch("/api/community").send({ commentsOnByDefault: true }));
  });
});

describe("subscriptions", () => {
  test("followed channels, and a feed of their videos", async () => {
    failed(await request(app).get("/api/subscriptions"), 401);
    assert.deepEqual(okBody(await ann.get("/api/subscriptions")), []);
    assert.equal(okBody(await ann.get("/api/subscriptions/feed")).items.length, 0);

    okBody(await ann.put(`/api/subscriptions/${creator.user._id}`));
    const channels = okBody(await ann.get("/api/subscriptions"));
    assert.deepEqual(channels.map((c) => [c.name, c.subscribers]), [["Cleo Makes", 1]]);
    const feed = okBody(await ann.get("/api/subscriptions/feed"));
    assert.ok(feed.items.length >= 1 && feed.items.every((v) => v.channel._id === creator.user._id));
    assert.equal(okBody(await bob.get("/api/subscriptions/feed")).items.length, 0, "only what you follow");
    assert.equal(okBody(await ann.get(`/api/subscriptions/${creator.user._id}`)).subscribers, 1);
  });

  test("the creator is told about a new subscriber once", async () => {
    okBody(await ann.delete(`/api/subscriptions/${creator.user._id}`));
    okBody(await ann.put(`/api/subscriptions/${creator.user._id}`));
    await settle();
    const subs = (await mine(creator)).items.filter((n) => n.type === "subscriber");
    assert.equal(subs.length, 1);
    assert.equal(subs[0].actor.name, "Ann");
  });
});

describe("notifications", () => {
  test("comments and replies are announced to the right people", async () => {
    const before = (await mine(creator)).unread;
    const top = okBody(await comment(bob, { text: "Notify the creator" }), 201);
    const answer = okBody(await comment(ann, { text: "Answering Bob", parentId: top._id }), 201);
    okBody(await comment(creator, { text: "I am the creator", parentId: top._id }), 201);
    await settle();

    const forCreator = (await mine(creator)).items;
    const newComment = forCreator.find((n) => n.type === "comment" && n.comment._id === top._id);
    assert.equal(newComment.actor.name, "Bob");
    assert.equal(newComment.video._id, video._id);
    assert.ok(!forCreator.some((n) => n.comment?._id === answer._id), "a reply to Bob is not the creator's news");
    assert.ok((await mine(creator)).unread > before);

    const forBob = (await mine(bob)).items.filter((n) => n.type === "reply");
    assert.deepEqual(forBob.filter((n) => n.comment?.text.startsWith("Answering") || n.comment?.text.startsWith("I am")).map((n) => n.actor.name).sort(), ["Ann", "Cleo Makes"]);
    assert.ok(forBob.every((n) => n.actor.name !== "Bob"));
    // Nothing for your own activity.
    okBody(await comment(creator, { text: "Talking to myself", parentId: (await comment(creator, { text: "Self" })).body.data._id }), 201);
    await settle();
    assert.ok(!(await mine(creator)).items.some((n) => n.actor?.name === "Cleo Makes"));
  });

  test("read, read all, delete, and only your own", async () => {
    const [one, two] = (await mine(creator)).items;
    okBody(await creator.post(`/api/notifications/${one._id}/read`));
    const unread = okBody(await creator.get("/api/notifications?unread=true"));
    assert.ok(!unread.items.some((n) => n._id === one._id));
    assert.equal(okBody(await creator.get("/api/notifications/unread-count")).unread, unread.unread);
    failed(await bob.post(`/api/notifications/${two._id}/read`), 404);
    failed(await bob.delete(`/api/notifications/${two._id}`), 404);
    okBody(await creator.post("/api/notifications/read-all"));
    assert.equal((await mine(creator)).unread, 0);
    okBody(await creator.delete(`/api/notifications/${two._id}`));
    assert.ok(!(await mine(creator)).items.some((n) => n._id === two._id));
    failed(await request(app).get("/api/notifications"), 401);
  });

  test("pages", async () => {
    const page = okBody(await creator.get("/api/notifications?limit=2"));
    assert.equal(page.items.length, 2);
    assert.equal(page.hasMore, true);
    const next = okBody(await creator.get("/api/notifications?limit=2&page=2"));
    assert.ok(!next.items.some((n) => page.items.some((p) => p._id === n._id)));
  });

  test("preferences switch kinds off", async () => {
    assert.deepEqual(okBody(await bob.get("/api/notifications/preferences")), { subscribers: true, comments: true, replies: true, videos: true, likes: true });
    okBody(await bob.put("/api/notifications/preferences").send({ replies: false }));
    const before = (await mine(bob)).items.length;
    const top = okBody(await comment(bob, { text: "Mine" }), 201);
    okBody(await comment(ann, { text: "A reply Bob will not hear about", parentId: top._id }), 201);
    await settle();
    assert.equal((await mine(bob)).items.length, before);
    failed(await bob.put("/api/notifications/preferences").send({ replies: "no" }), 400);
    okBody(await bob.put("/api/notifications/preferences").send({ replies: true }));
  });

  test("clearing removes everything", async () => {
    okBody(await ann.delete("/api/notifications"));
    assert.equal((await mine(ann)).items.length, 0);
  });
});

describe("new video announcements", () => {
  const publish = async (details) => {
    const made = await uploadVideo(creator, details);
    await processing.processingIdle();
    await settle();
    return made;
  };
  const videoNews = async (who) => (await mine(who)).items.filter((n) => n.type === "video");

  test("subscribers are told when a video is ready, once", async () => {
    okBody(await bob.put(`/api/subscriptions/${creator.user._id}`));
    const made = await publish({ videotitle: "Fresh upload" });
    await notifications.announceNewVideos();
    await settle();
    for (const who of [ann, bob]) {
      const news = (await videoNews(who)).filter((n) => n.video?._id === made._id);
      assert.equal(news.length, 1);
      assert.equal(news[0].actor.name, "Cleo Makes");
    }
    assert.equal((await videoNews(cy)).filter((n) => n.video?._id === made._id).length, 0, "not a subscriber");
    assert.equal(await notifications.announceNewVideos(), 0, "nothing left to announce");
  });

  test("drafts, private and scheduled videos wait until they are public", async () => {
    const draft = await publish({ videotitle: "Draft one", publish: false });
    const hidden = await publish({ videotitle: "Private one", visibility: "private" });
    const later = await publish({ videotitle: "Scheduled one", publish: false });
    await creator.patch(`/api/videos/${later._id}`).send({ status: "scheduled", publishAt: new Date(Date.now() + 3600_000).toISOString() });
    await notifications.announceNewVideos();
    const ids = (await videoNews(ann)).map((n) => n.video?._id);
    for (const waiting of [draft, hidden, later]) assert.ok(!ids.includes(waiting._id));

    // The draft is published.
    okBody(await creator.patch(`/api/videos/${draft._id}`).send({ status: "published" }));
    await settle();
    assert.ok((await videoNews(ann)).some((n) => n.video?._id === draft._id));

    // The scheduled time arrives.
    await Video.updateOne({ _id: later._id }, { publishAt: new Date(Date.now() - 1000) });
    assert.equal(await notifications.announceNewVideos(), 1);
    await settle();
    assert.ok((await videoNews(ann)).some((n) => n.video?._id === later._id));
  });

  test("a subscriber who switched them off hears nothing; old videos are never announced", async () => {
    okBody(await bob.put("/api/notifications/preferences").send({ videos: false }));
    const made = await publish({ videotitle: "After the switch" });
    await notifications.announceNewVideos();
    await settle();
    assert.ok(!(await videoNews(bob)).some((n) => n.video?._id === made._id));

    const old = await publish({ videotitle: "Old video" });
    // createdAt is protected from changes through the model, so this goes to the collection.
    await Video.collection.updateOne({ _id: new mongoose.Types.ObjectId(old._id) }, { $unset: { notifiedAt: 1 }, $set: { createdAt: new Date(Date.now() - 30 * 86400_000) } });
    assert.equal(await notifications.announceNewVideos(), 0);
  });

  test("deleting a video removes what was said about it", async () => {
    const made = await publish({ videotitle: "Short lived" });
    await notifications.announceNewVideos();
    await settle();
    assert.ok((await videoNews(ann)).some((n) => n.video?._id === made._id));
    okBody(await creator.delete(`/api/videos/${made._id}`));
    assert.equal(await Notification.countDocuments({ video: made._id }), 0);
  });
});

describe("live delivery", () => {
  test("a notification reaches the open page at once, and only that person's", async () => {
    const { attachRealtime } = await import("../realtime/index.js");
    const server = http.createServer(t.app);
    const sockets = attachRealtime(server, t.config);
    await new Promise((resolve) => server.listen(0, resolve));
    const url = `http://127.0.0.1:${server.address().port}`;

    const open = (who) =>
      new Promise((resolve, reject) => {
        const socket = connect(url, { auth: { token: who.token }, transports: ["websocket"] });
        socket.on("connect", () => resolve(socket));
        socket.on("connect_error", reject);
      });
    const forBob = await open(bob);
    const forCy = await open(cy);
    const heard = { bob: [], cy: [] };
    forBob.on("notification", (n) => heard.bob.push(n));
    forCy.on("notification", (n) => heard.cy.push(n));

    okBody(await comment(ann, { text: "Live reply", parentId: okBody(await comment(bob, { text: "Live parent" }), 201)._id }), 201);
    for (let i = 0; i < 50 && !heard.bob.length; i += 1) await settle();
    assert.equal(heard.bob.length, 1);
    assert.equal(heard.bob[0].type, "reply");
    assert.equal(heard.bob[0].actor.name, "Ann");
    assert.equal(heard.cy.length, 0);

    // Someone not signed in cannot listen.
    await assert.rejects(
      new Promise((resolve, reject) => {
        const anonymous = connect(url, { transports: ["websocket"] });
        anonymous.on("connect", () => resolve(anonymous));
        anonymous.on("connect_error", (error) => { anonymous.close(); reject(error); });
      })
    );
    forBob.close();
    forCy.close();
    await new Promise((resolve) => sockets.close(resolve));
  });
});
