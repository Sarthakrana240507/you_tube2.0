import test, { after, before, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import request from "supertest";
import { failed, okBody, sampleVideo, startTestApp, uploadVideo } from "./helpers.js";

let t, app, Video, Comment, PlaylistItem, processing, videos, mediaDir;
let creator, viewer, admin;

const idle = () => processing.processingIdle();
const feedTitles = async (who) => okBody(await (who ?? request(app)).get("/api/videos")).items.map((v) => v.videotitle);
const show = async (id, who) => (who ?? request(app)).get(`/api/videos/${id}`);
const edit = (id, changes, who = creator) => who.patch(`/api/videos/${id}`).send(changes);
const soon = (ms) => new Date(Date.now() + ms).toISOString();

before(async () => {
  t = await startTestApp();
  ({ app } = t);
  mediaDir = `${t.uploadDir}-media`;
  Video = (await import("../models/Video.js")).default;
  Comment = (await import("../models/Comment.js")).default;
  PlaylistItem = (await import("../models/PlaylistItem.js")).default;
  processing = await import("../services/processing.js");
  videos = await import("../services/videos.js");
  const users = (await import("../models/Auth.js")).default;

  creator = await t.signUp("Cara", "cara@example.com");
  viewer = await t.signUp("Vik", "vik@example.com");
  admin = await t.signUp("Adi", "adi@example.com");
  await users.updateOne({ _id: admin.user._id }, { role: "admin" });
  okBody(await creator.patch("/api/users/me").send({ channelname: "Cara Studio" }));
});
after(() => t.stop());

describe("processing", () => {
  let video;

  test("an upload becomes a thumbnail and real quality variants", async () => {
    const queued = await uploadVideo(creator, { videotitle: "Two qualities" }, { buffer: sampleVideo({ width: 854, height: 480, seconds: 2 }) });
    assert.equal(queued.processing.state, "queued");
    assert.equal(queued.playback, undefined, "not playable yet");
    assert.deepEqual(await feedTitles(), [], "not listed until it is ready");
    await idle();

    video = okBody(await show(queued._id, creator));
    assert.equal(video.processing.state, "ready");
    assert.equal(video.duration, 2);
    assert.deepEqual(video.qualities, [360, 480], "nothing larger than the original");
    assert.match(video.playback.hls, /^\/media\/[\w.-]+\/[a-f0-9]{24}\/master\.m3u8$/);

    const master = await request(app).get(video.playback.hls);
    assert.equal(master.status, 200);
    const text = master.text ?? master.body.toString();
    assert.match(text, /RESOLUTION=640x360\n360\/index\.m3u8/);
    assert.match(text, /RESOLUTION=854x480\n480\/index\.m3u8/);
    const base = video.playback.hls.replace("master.m3u8", "");
    const list = await request(app).get(`${base}360/index.m3u8`);
    assert.equal(list.status, 200);
    assert.equal((await request(app).get(`${base}360/seg_000.ts`)).status, 200);
    assert.equal((await request(app).get(video.thumbnail)).headers["content-type"], "image/jpeg");
    assert.equal((await request(app).get(video.playback.download)).headers["content-disposition"], "attachment");
  });

  test("files need a valid signature for that video, and storage details stay private", async () => {
    const [, , token, id] = video.playback.hls.split("/");
    for (const url of [
      `/media/${token}x/${id}/master.m3u8`,
      `/media/1.abc/${id}/master.m3u8`,
      `/media/${token}/0123456789abcdef01234567/master.m3u8`,
      `/media/${token}/${id}/..%2f..%2fsecret`,
      `/uploads/${id}/source.mp4`,
    ]) {
      assert.equal((await request(app).get(url)).status, 404, url);
    }
    const seenByOthers = okBody(await show(id));
    assert.equal(seenByOthers.media, undefined);
    assert.equal(seenByOthers.processing, undefined);
    assert.ok(seenByOthers.playback.hls);
  });

  test("files that are not videos are refused and removed", async () => {
    const count = await Video.countDocuments();
    for (const body of ["just some text", "#EXTM3U\n#EXTINF:1,\nfile:///etc/passwd\n"]) {
      const session = okBody(await creator.post("/api/uploads").send({ fileName: "a.mp4", size: body.length, videotitle: "fake" }), 201);
      okBody(await creator.post(`/api${session.target.url}`).attach("file", Buffer.from(body), { filename: "a.mp4" }));
      failed(await creator.post(`/api/uploads/${session.uploadId}/complete`), 415);
    }
    assert.equal(await Video.countDocuments(), count);
  });

  test("a failed conversion is reported and can be retried", async () => {
    const queued = await uploadVideo(creator, { videotitle: "Broken later" });
    await idle();
    const source = path.join(mediaDir, queued._id, "source.mp4");
    const good = fs.readFileSync(source);
    fs.writeFileSync(source, "damaged");
    await Video.updateOne({ _id: queued._id }, { "processing.state": "queued" });
    processing.enqueue(queued._id);
    await idle();

    let mine = okBody(await show(queued._id, creator));
    assert.equal(mine.processing.state, "failed");
    assert.equal(mine.processing.error, "This video could not be processed");
    failed(await show(queued._id), 404);
    failed(await viewer.post(`/api/videos/${queued._id}/reprocess`), 404);

    fs.writeFileSync(source, good);
    okBody(await creator.post(`/api/videos/${queued._id}/reprocess`));
    await idle();
    mine = okBody(await show(queued._id, creator));
    assert.equal(mine.processing.state, "ready");
    failed(await creator.post(`/api/videos/${queued._id}/reprocess`), 409);
    okBody(await creator.delete(`/api/videos/${queued._id}`));
  });

  test("work interrupted by a restart is picked up, but not for ever", async () => {
    const queued = await uploadVideo(creator, { videotitle: "Interrupted" });
    await idle();
    await Video.updateOne({ _id: queued._id }, { "processing.state": "processing", "processing.attempts": 1 });
    await processing.recoverProcessing();
    await idle();
    assert.equal((await Video.findById(queued._id)).processing.state, "ready");

    await Video.updateOne({ _id: queued._id }, { "processing.state": "processing", "processing.attempts": 3 });
    await processing.recoverProcessing();
    assert.equal((await Video.findById(queued._id)).processing.state, "failed");
    okBody(await creator.delete(`/api/videos/${queued._id}`));
  });

  test("abandoned uploads are cleared away", async () => {
    const count = await Video.countDocuments();
    okBody(await creator.post("/api/uploads").send({ fileName: "a.mp4", size: 10, videotitle: "never sent" }), 201);
    assert.equal(await videos.cleanupUploads(), 0, "still fresh");
    assert.equal(await videos.cleanupUploads(new Date(Date.now() + 25 * 60 * 60 * 1000)), 1);
    assert.equal(await Video.countDocuments(), count);
  });
});

describe("visibility and publishing", () => {
  let id;
  const hiddenFrom = async (who) => {
    failed(await show(id, who), 404);
    assert.ok(!(await feedTitles(who)).includes("Lifecycle"));
  };

  test("a draft is only visible to its owner and administrators", async () => {
    const video = await uploadVideo(creator, { videotitle: "Lifecycle", publish: false });
    id = video._id;
    await idle();
    await hiddenFrom();
    await hiddenFrom(viewer);
    okBody(await show(id, creator));
    okBody(await show(id, admin));
    for (const url of [`/api/comments/${id}`, `/api/videos/${id}/related`]) failed(await viewer.get(url), 404);
    for (const url of [`/api/reactions/${id}/like`, `/api/watch-later/${id}`, `/api/history/${id}`, `/api/downloads/${id}`]) {
      failed(await viewer.post(url), 404);
    }
    failed(await viewer.post(`/api/videos/${id}/watch`).send({ position: 0, watched: 1 }), 404);
    failed(await viewer.get(`/api/videos/${id}/captions`), 404);
    failed(await viewer.post("/api/comments").send({ videoId: id, text: "hi" }), 404);
    failed(await viewer.post(`/api/reports/videos/${id}`).send({ reason: "spam" }), 404);
  });

  test("publishing, unlisted and private", async () => {
    okBody(await edit(id, { status: "published" }));
    assert.ok((await feedTitles()).includes("Lifecycle"));
    okBody(await viewer.post(`/api/watch-later/${id}`));

    okBody(await edit(id, { visibility: "unlisted" }));
    assert.ok(!(await feedTitles(viewer)).includes("Lifecycle"));
    okBody(await show(id));
    assert.equal(okBody(await request(app).get(`/api/videos?uploader=${creator.user._id}&q=Lifecycle`)).total, 0);

    okBody(await edit(id, { visibility: "private" }));
    await hiddenFrom(viewer);
    assert.deepEqual(okBody(await viewer.get("/api/watch-later")), [], "saved lists stop showing it");
    okBody(await edit(id, { visibility: "public" }));
    assert.equal(okBody(await viewer.get("/api/watch-later")).length, 1);
  });

  test("scheduled videos appear when their time comes", async () => {
    failed(await edit(id, { status: "scheduled" }), 400);
    failed(await edit(id, { status: "scheduled", publishAt: soon(-1000) }), 400);
    okBody(await edit(id, { status: "scheduled", publishAt: soon(60_000) }));
    await hiddenFrom(viewer);
    await Video.updateOne({ _id: id }, { publishAt: soon(-1000), publishedAt: soon(-1000) });
    assert.ok((await feedTitles()).includes("Lifecycle"));
    okBody(await show(id));
  });

  test("age-restricted videos need a signed-in viewer", async () => {
    okBody(await edit(id, { status: "published", audience: "adult" }));
    failed(await show(id), 403, "SIGN_IN_REQUIRED");
    assert.ok(!(await feedTitles()).includes("Lifecycle"));
    okBody(await show(id, viewer));
    assert.ok((await feedTitles(viewer)).includes("Lifecycle"));
    okBody(await edit(id, { audience: "everyone" }));
  });

  test("details, comments setting and ownership", async () => {
    const changes = { videotitle: "Lifecycle", description: "d", category: "science", tags: ["a", "b"], language: "en", license: "cc-by", commentsEnabled: false };
    const saved = okBody(await edit(id, changes));
    for (const [key, value] of Object.entries(changes)) assert.deepEqual(saved[key], value, key);
    failed(await viewer.post("/api/comments").send({ videoId: id, text: "hi" }), 403, "COMMENTS_OFF");

    failed(await edit(id, { videotitle: "" }), 400);
    failed(await edit(id, { visibility: "hidden" }), 400);
    failed(await edit(id, { videotitle: "mine now" }, viewer), 404);
    failed(await viewer.delete(`/api/videos/${id}`), 404);
    failed(await viewer.get(`/api/studio/videos/${id}`), 404);
    assert.deepEqual(okBody(await viewer.get("/api/studio/videos")), []);
    okBody(await edit(id, { commentsEnabled: true }));
  });

  test("a custom thumbnail replaces the generated one and can be removed", async () => {
    const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
    failed(await creator.post(`/api/videos/${id}/thumbnail`).attach("image", Buffer.from("no"), "t.png"), 415);
    const custom = okBody(await creator.post(`/api/videos/${id}/thumbnail`).attach("image", png, "t.png"));
    assert.match(custom.thumbnail, /custom-[\w-]+\.png$/);
    assert.equal((await request(app).get(custom.thumbnail)).status, 200);
    const restored = okBody(await creator.delete(`/api/videos/${id}/thumbnail`));
    assert.match(restored.thumbnail, /thumb\.jpg$/);
  });

  test("deleting removes the files and everything attached", async () => {
    okBody(await viewer.post("/api/comments").send({ videoId: id, text: "Nice" }), 201);
    const list = okBody(await viewer.post("/api/playlists").send({ title: "L" }), 201);
    okBody(await viewer.put(`/api/playlists/${list._id}/videos/${id}`));
    const [mine] = okBody(await creator.get("/api/studio/videos")).filter((v) => v._id === id);
    assert.deepEqual([mine.commentCount, mine.playlistCount], [1, 1]);

    okBody(await creator.delete(`/api/videos/${id}`));
    failed(await show(id, creator), 404);
    assert.equal(fs.existsSync(path.join(mediaDir, id)), false);
    assert.equal(await Comment.countDocuments({ videoId: id }), 0);
    assert.equal(await PlaylistItem.countDocuments({ videoid: id }), 0);
    assert.deepEqual(okBody(await viewer.get("/api/watch-later")), []);
  });
});
