import test, { after, before, describe } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { failed, okBody, startTestApp, uploadVideo } from "./helpers.js";

let t, app, History, Playlist, PlaylistItem, SavedPlaylist, Video, processing;
let cleo, ann, bob, videos;
const MISSING = "6b2a044fea99daae237f5728";

const titles = (rows) => rows.map((row) => row.videoid?.videotitle ?? row.videotitle ?? row.title);
const get = async (url, who) => okBody(await (who ?? request(app)).get(url));

before(async () => {
  t = await startTestApp();
  ({ app } = t);
  History = (await import("../models/history.js")).default;
  Playlist = (await import("../models/Playlist.js")).default;
  PlaylistItem = (await import("../models/PlaylistItem.js")).default;
  SavedPlaylist = (await import("../models/SavedPlaylist.js")).default;
  Video = (await import("../models/Video.js")).default;
  processing = await import("../services/processing.js");
  cleo = await t.signUp("Cleo", "cleo@example.com");
  ann = await t.signUp("Ann", "ann@example.com");
  bob = await t.signUp("Bob", "bob@example.com");
  okBody(await cleo.patch("/api/users/me").send({ channelname: "Cleo Makes" }));
  videos = {};
  for (const [name, extra] of [
    ["one", {}], ["two", {}], ["three", {}], ["hidden", { visibility: "private" }],
  ]) {
    videos[name] = await uploadVideo(cleo, { videotitle: name, ...extra });
  }
  await processing.processingIdle();
});
after(() => t.stop());

describe("playlists", () => {
  let list;

  test("create with a description and visibility; private by default", async () => {
    failed(await ann.post("/api/playlists").send({ title: "x", visibility: "secret" }), 400);
    const plain = okBody(await ann.post("/api/playlists").send({ title: "Plain" }), 201);
    assert.equal(plain.visibility, "private");
    list = okBody(await ann.post("/api/playlists").send({ title: "Study", description: "For exams", visibility: "unlisted" }), 201);
    assert.equal(list.description, "For exams");
    assert.equal(list.visibility, "unlisted");
  });

  test("videos keep the order they were added in, and can be reordered", async () => {
    for (const name of ["one", "two", "three"]) okBody(await ann.put(`/api/playlists/${list._id}/videos/${videos[name]._id}`));
    assert.deepEqual(titles(await get(`/api/playlists/${list._id}/videos`, ann)), ["one", "two", "three"]);
    const ids = ["three", "one", "two"].map((n) => videos[n]._id);
    okBody(await ann.put(`/api/playlists/${list._id}/order`).send({ videoIds: ids }));
    assert.deepEqual(titles(await get(`/api/playlists/${list._id}/videos`, ann)), ["three", "one", "two"]);
    // A private video of someone else cannot be added.
    failed(await ann.put(`/api/playlists/${list._id}/videos/${videos.hidden._id}`), 404);
  });

  test("a reorder must name exactly the videos in the playlist", async () => {
    const [a, b] = [videos.one._id, videos.two._id];
    failed(await ann.put(`/api/playlists/${list._id}/order`).send({ videoIds: [a, b] }), 409);
    failed(await ann.put(`/api/playlists/${list._id}/order`).send({ videoIds: [a, a, b] }), 409);
    failed(await ann.put(`/api/playlists/${list._id}/order`).send({ videoIds: ["nope"] }), 400);
    failed(await bob.put(`/api/playlists/${list._id}/order`).send({ videoIds: [a] }), 404);
  });

  test("edit: rename, describe, change visibility; only the owner", async () => {
    const edited = okBody(await ann.patch(`/api/playlists/${list._id}`).send({ title: "Exams", visibility: "public" }));
    assert.equal(edited.title, "Exams");
    assert.equal(edited.visibility, "public");
    assert.equal(edited.description, "For exams", "what was not sent is kept");
    failed(await ann.patch(`/api/playlists/${list._id}`).send({ title: " " }), 400);
    failed(await bob.patch(`/api/playlists/${list._id}`).send({ title: "Mine now" }), 404);
    failed(await request(app).patch(`/api/playlists/${list._id}`).send({ title: "x" }), 401);
  });

  test("who can open it: private only the owner, unlisted and public anyone with the link", async () => {
    const plain = (await get("/api/playlists", ann)).find((p) => p.title === "Plain");
    for (const who of [bob, undefined]) failed(await (who ?? request(app)).get(`/api/playlists/${plain._id}`), 404);
    failed(await bob.get(`/api/playlists/${plain._id}/videos`), 404);
    assert.equal(okBody(await ann.get(`/api/playlists/${plain._id}`)).isOwner, true);

    okBody(await ann.patch(`/api/playlists/${list._id}`).send({ visibility: "unlisted" }));
    const seen = okBody(await request(app).get(`/api/playlists/${list._id}`));
    assert.equal(seen.owner.name, "Ann");
    assert.equal(seen.isOwner, false);
    assert.equal(seen.count, 3);
    assert.deepEqual(titles(await get(`/api/playlists/${list._id}/videos`)), ["three", "one", "two"]);
    assert.equal(JSON.stringify(seen).includes("@example.com"), false);
    // Unlisted is not listed on the channel; public is.
    assert.deepEqual(await get(`/api/users/${ann.user._id}/playlists`), []);
    okBody(await ann.patch(`/api/playlists/${list._id}`).send({ visibility: "public" }));
    assert.deepEqual((await get(`/api/users/${ann.user._id}/playlists`)).map((p) => p.title), ["Exams"]);
    assert.equal((await get(`/api/users/${ann.user._id}`)).tabs.playlists, true);
    assert.equal((await get(`/api/users/${bob.user._id}`)).tabs.playlists, false);
  });

  test("other people only see the videos they may watch", async () => {
    const shared = okBody(await cleo.post("/api/playlists").send({ title: "Mixed", visibility: "public" }), 201);
    for (const name of ["one", "hidden"]) okBody(await cleo.put(`/api/playlists/${shared._id}/videos/${videos[name]._id}`));
    assert.deepEqual(titles(await get(`/api/playlists/${shared._id}/videos`, cleo)), ["one", "hidden"], "the owner sees both");
    assert.deepEqual(titles(await get(`/api/playlists/${shared._id}/videos`, bob)), ["one"]);
    assert.equal(okBody(await bob.get(`/api/playlists/${shared._id}`)).count, 1);
    assert.equal(okBody(await cleo.get(`/api/playlists/${shared._id}`)).count, 2);
    assert.deepEqual((await get(`/api/users/${cleo.user._id}/playlists`)).map((p) => [p.title, p.count]), [["Mixed", 1]]);
    assert.ok((await get(`/api/users/${cleo.user._id}/playlists`))[0].thumbnail);
  });

  test("saving someone else's playlist", async () => {
    failed(await ann.put(`/api/playlists/${list._id}/save`), 400);
    failed(await bob.put(`/api/playlists/${MISSING}/save`), 404);
    okBody(await bob.put(`/api/playlists/${list._id}/save`));
    okBody(await bob.put(`/api/playlists/${list._id}/save`));
    assert.equal(await SavedPlaylist.countDocuments({ playlist: list._id }), 1);
    assert.equal(okBody(await bob.get(`/api/playlists/${list._id}`)).saved, true);
    const saved = await get("/api/playlists/saved", bob);
    assert.deepEqual(saved.map((p) => [p.title, p.owner.name, p.count]), [["Exams", "Ann", 3]]);
    // Made private, it leaves the list; made public again it returns.
    okBody(await ann.patch(`/api/playlists/${list._id}`).send({ visibility: "private" }));
    assert.deepEqual(await get("/api/playlists/saved", bob), []);
    failed(await bob.get(`/api/playlists/${list._id}`), 404);
    okBody(await ann.patch(`/api/playlists/${list._id}`).send({ visibility: "public" }));
    assert.equal((await get("/api/playlists/saved", bob)).length, 1);
    okBody(await bob.delete(`/api/playlists/${list._id}/save`));
    assert.deepEqual(await get("/api/playlists/saved", bob), []);
    okBody(await bob.put(`/api/playlists/${list._id}/save`));
  });

  test("remove a video; deleting the playlist removes items and saves", async () => {
    okBody(await ann.delete(`/api/playlists/${list._id}/videos/${videos.one._id}`));
    assert.deepEqual(titles(await get(`/api/playlists/${list._id}/videos`, ann)), ["three", "two"]);
    failed(await bob.delete(`/api/playlists/${list._id}`), 404);
    okBody(await ann.delete(`/api/playlists/${list._id}`));
    assert.equal(await PlaylistItem.countDocuments({ playlist: list._id }), 0);
    assert.equal(await SavedPlaylist.countDocuments({ playlist: list._id }), 0);
    assert.deepEqual(await get("/api/playlists/saved", bob), []);
  });

  test("a deleted video leaves every playlist", async () => {
    const mine = okBody(await ann.post("/api/playlists").send({ title: "Keeper", visibility: "public" }), 201);
    okBody(await ann.put(`/api/playlists/${mine._id}/videos/${videos.two._id}`));
    const spare = await uploadVideo(cleo, { videotitle: "spare" });
    await processing.processingIdle();
    okBody(await ann.put(`/api/playlists/${mine._id}/videos/${spare._id}`));
    okBody(await cleo.delete(`/api/videos/${spare._id}`));
    assert.deepEqual(titles(await get(`/api/playlists/${mine._id}/videos`, ann)), ["two"]);
  });
});

describe("history controls", () => {
  test("pausing stops new entries, resuming starts again, clearing empties it", async () => {
    assert.deepEqual(await get("/api/history/settings", bob), { paused: false });
    okBody(await bob.post(`/api/history/${videos.one._id}`));
    assert.equal((await get("/api/history", bob)).length, 1);

    assert.deepEqual(okBody(await bob.put("/api/history/settings").send({ paused: true })), { paused: true });
    assert.equal(okBody(await bob.post(`/api/history/${videos.two._id}`)).recorded, false);
    // Watching while paused leaves no entry either.
    okBody(await bob.post(`/api/videos/${videos.two._id}/watch`).send({ position: 0, watched: 0 }));
    assert.equal((await get("/api/history", bob)).length, 1, "nothing new");
    assert.equal(await History.countDocuments({ viewer: bob.user._id, videoid: videos.two._id }), 0);

    okBody(await bob.put("/api/history/settings").send({ paused: false }));
    assert.equal(okBody(await bob.post(`/api/history/${videos.two._id}`)).recorded, true);
    assert.equal((await get("/api/history", bob)).length, 2);

    failed(await bob.put("/api/history/settings").send({ paused: "yes" }), 400);
    failed(await request(app).put("/api/history/settings").send({ paused: true }), 401);

    assert.equal(okBody(await bob.delete("/api/history")).removed, 2);
    assert.deepEqual(await get("/api/history", bob), []);
    failed(await request(app).delete("/api/history"), 401);
  });

  test("one entry can be removed, and only your own", async () => {
    okBody(await ann.post(`/api/history/${videos.one._id}`));
    const [entry] = await get("/api/history", ann);
    failed(await bob.delete(`/api/history/${entry._id}`), 404);
    okBody(await ann.delete(`/api/history/${entry._id}`));
    assert.deepEqual(await get("/api/history", ann), []);
  });
});

describe("recommendations", () => {
  let fan, others;
  const names = (feed) => feed.items.map((v) => v.videotitle);
  const forYou = async (who) => okBody(await who.get("/api/videos?sort=recommended&limit=48"));

  before(async () => {
    fan = await t.signUp("Fay", "fay@example.com");
    const maker = await t.signUp("Mia", "mia@example.com");
    const other = await t.signUp("Otis", "otis@example.com");
    okBody(await maker.patch("/api/users/me").send({ channelname: "Mia Music" }));
    okBody(await other.patch("/api/users/me").send({ channelname: "Otis Other" }));
    const make = async (who, videotitle, extra) => {
      const v = await uploadVideo(who, { videotitle, ...extra });
      await processing.processingIdle();
      return v;
    };
    others = {
      jazzA: await make(maker, "Jazz basics", { category: "music", tags: ["jazz", "piano"] }),
      jazzB: await make(maker, "Jazz advanced", { category: "music", tags: ["jazz"] }),
      piano: await make(other, "Piano tips", { category: "education", tags: ["piano"] }),
      cooking: await make(other, "Cooking pasta", { category: "entertainment", tags: ["food"] }),
      gaming: await make(other, "Speedrun", { category: "gaming", tags: ["speedrun"] }),
    };
  });

  test("with no activity there is nothing personal to say", async () => {
    const feed = await forYou(fan);
    assert.equal(feed.items.length >= 5, true);
    assert.ok(feed.items.every((v) => v.reasons.length === 0));
  });

  test("watching, liking and subscribing change the order, and each pick says why", async () => {
    // Fay watched a jazz video all the way and liked a piano one.
    okBody(await fan.post(`/api/history/${others.jazzA._id}`));
    await History.updateOne({ viewer: fan.user._id, videoid: others.jazzA._id }, { watchSeconds: 500 });
    okBody(await fan.post(`/api/reactions/${others.piano._id}/like`));
    const feed = await forYou(fan);
    const order = names(feed);
    // A like counts double a watch, so what she liked comes first; what she watched follows.
    assert.equal(order[0], "Piano tips", "the liked video's category, tag and channel");
    assert.ok(order.indexOf("Jazz advanced") < order.indexOf("Cooking pasta"), "same category, tag and channel as what she watched");
    assert.equal(order.at(-1), "Jazz basics", "already watched to the end goes last");
    const first = feed.items[0];
    assert.ok(first.reasons.length > 0 && first.reasons.length <= 2);
    assert.match(first.reasons.join(" "), /Education|piano|channel/);
    assert.match(feed.items.find((v) => v.videotitle === "Jazz advanced").reasons.join(" "), /Music|jazz/);
    // Nothing about food, but its channel is one she liked a video from.
    assert.deepEqual(feed.items.find((v) => v.videotitle === "Cooking pasta").reasons, ["From a channel you watch often"]);

    // Subscribing to a channel lifts all of its videos.
    const rankBefore = order.indexOf("Cooking pasta");
    okBody(await fan.put(`/api/subscriptions/${others.cooking.uploader}`));
    const after = await forYou(fan);
    assert.ok(names(after).indexOf("Cooking pasta") < rankBefore, "moves up after subscribing");
    assert.ok(after.items.find((v) => v.videotitle === "Cooking pasta").reasons.includes("From a channel you subscribe to"));
  });

  test("a few accidental seconds teach nothing, but real watching does", async () => {
    const quick = await t.signUp("Quin", "quin@example.com");
    okBody(await quick.post(`/api/history/${others.gaming._id}`));
    await History.updateOne({ viewer: quick.user._id }, { watchSeconds: 2, position: 2 });
    assert.ok((await forYou(quick)).items.every((v) => v.reasons.length === 0), "2 seconds is not interest");
    await History.updateOne({ viewer: quick.user._id }, { watchSeconds: 90, position: 90 });
    const learned = await forYou(quick);
    assert.match(learned.items.find((v) => v.videotitle === "Speedrun").reasons.join(" "), /channel|Gaming/);
  });

  test("the recommendation rules are in one place with their weights", async () => {
    const { WEIGHTS, engagement } = await import("../services/recommendations.js");
    assert.ok(WEIGHTS.category > WEIGHTS.tag && WEIGHTS.finished < 0);
    assert.equal(engagement({ watchSeconds: 0, position: 0 }, 100), 0.5, "records from before watch time was kept say little");
    assert.equal(engagement({ watchSeconds: 50 }, 100), 0.5);
    assert.equal(engagement({ watchSeconds: 4 }, 100), 0);
    assert.equal(engagement({ watchSeconds: 500 }, 100), 1);
  });
});
