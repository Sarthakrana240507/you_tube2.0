// The cloud storage path, against a stand-in for Cloudinary's HTTP API. It checks what this server
// sends and how it reacts to the answers, not Cloudinary itself.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { okBody, failed, startTestApp } from "./helpers.js";

process.env.CLOUDINARY_URL = "cloudinary://111:shh-secret@demo-cloud";

const MASTER = `#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360
a.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=1400000,RESOLUTION=854x480
b.m3u8
`;

const cloud = { calls: [], videos: new Map(), converted: false };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

async function fakeCloudinary(input, options = {}) {
  const url = new URL(input);
  const method = options.method ?? "GET";
  const form = options.body instanceof FormData ? Object.fromEntries(options.body) : null;
  cloud.calls.push({ method, path: url.pathname, form, body: options.body });
  if (url.hostname === "res.cloudinary.com") {
    return cloud.converted ? new Response(MASTER) : new Response("", { status: 423 });
  }
  if (url.pathname.endsWith("/streaming_profiles/yourtube_hls")) return json({ error: { message: "missing" } }, 404);
  if (url.pathname.includes("/resources/video/authenticated/")) {
    const stored = cloud.videos.get(url.pathname.split("/").at(-1));
    return stored ? json(stored) : json({ error: { message: "not found" } }, 404);
  }
  if (url.pathname.endsWith("/image/upload")) {
    return json({ secure_url: `https://res.cloudinary.com/demo-cloud/image/upload/v1/${form.public_id}.png` });
  }
  return json({ result: "ok" });
}

const until = async (check) => {
  for (let i = 0; i < 100; i += 1) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert.fail("timed out");
};

let app, owner, service, realFetch;
before(async () => {
  realFetch = globalThis.fetch;
  globalThis.fetch = fakeCloudinary;
  app = await startTestApp();
  service = await import("../services/cloudinary.js");
  Object.assign(service.timing, { firstMs: 10, laterMs: 10 });
  owner = await app.signUp("Cleo", "cleo@example.com");
  okBody(await owner.patch("/api/users/me").send({ channelname: "Cleo Cloud" }));
});
after(async () => {
  await app.stop();
  globalThis.fetch = realFetch;
});

const announce = async (details = {}) =>
  okBody(await owner.post("/api/uploads").send({ fileName: "clip.mp4", size: 5000, videotitle: "Cloud clip", publish: true, ...details }), 201);

describe("cloud storage", () => {
  test("signatures follow Cloudinary's published example", () => {
    const params = { timestamp: 1315060510, public_id: "sample_image", eager: "w_400,h_300,c_pad|w_260,h_200,c_crop" };
    assert.equal(service.signParams(params, "abcd"), "bfd09f95f331f558cbd1320e67aa8d488770583e");
  });

  test("upload, convert, deliver and delete", async () => {
    const session = await announce();
    const { url, fields } = session.target;
    assert.equal(url, "https://api.cloudinary.com/v1_1/demo-cloud/video/upload");
    assert.equal(fields.public_id, `yourtube_${session.videoId}`);
    assert.equal(fields.type, "authenticated");
    assert.equal(fields.eager, "sp_yourtube_hls/m3u8");
    const { signature, api_key, ...sent } = fields;
    assert.equal(api_key, "111");
    assert.equal(signature, service.signParams(sent, "shh-secret"));
    assert.ok(!JSON.stringify(session).includes("shh-secret"));

    const profile = cloud.calls.find((call) => call.method === "POST" && call.path.endsWith("/streaming_profiles"));
    const steps = JSON.parse(JSON.parse(profile.body).representations);
    assert.equal(steps.length, 4);
    assert.equal(steps[0].transformation, "c_limit,w_640,h_640,br_800k");

    failed(await owner.post(`/api/uploads/${session.uploadId}/complete`), 409);
    cloud.videos.set(fields.public_id, { width: 854, height: 480, duration: 4.04, bytes: 5000, format: "mp4" });
    const queued = okBody(await owner.post(`/api/uploads/${session.uploadId}/complete`), 201);
    assert.equal(queued.processing.state, "processing");
    assert.equal(queued.playback, undefined);
    assert.equal(okBody(await owner.get("/api/videos")).total, 0);

    cloud.converted = true;
    let video;
    await until(async () => (video = okBody(await owner.get(`/api/videos/${session.videoId}`))).processing.state === "ready");
    // Only what the playlist really lists.
    assert.deepEqual(video.qualities, [360, 480]);
    const expected = createHash("sha1")
      .update(`sp_yourtube_hls/${fields.public_id}.m3u8shh-secret`)
      .digest("base64url")
      .slice(0, 8);
    assert.equal(
      video.playback.hls,
      `https://res.cloudinary.com/demo-cloud/video/authenticated/s--${expected}--/sp_yourtube_hls/${fields.public_id}.m3u8`
    );
    assert.match(video.playback.download, /\/fl_attachment\/yourtube_\w+\.mp4$/);
    assert.match(video.thumbnail, /so_auto/);

    okBody(await owner.delete(`/api/videos/${session.videoId}`));
    assert.ok(cloud.calls.some((call) => call.path.endsWith("/video/destroy") && call.form.public_id === fields.public_id));
  });

  test("the file endpoint of this server refuses cloud uploads", async () => {
    const session = await announce();
    failed(
      await owner.post(`/api/uploads/${session.uploadId}/file`).attach("file", Buffer.from("x"), "clip.mp4"),
      409
    );
    okBody(await owner.delete(`/api/uploads/${session.uploadId}`));
  });

  test("a file that is too large or has no picture is removed", async () => {
    for (const [stored, status] of [
      [{ width: 640, height: 360, bytes: 5 * 1024 * 1024, format: "mp4" }, 413],
      [{ bytes: 5000, format: "mp4" }, 415],
    ]) {
      const session = await announce();
      cloud.videos.set(session.target.fields.public_id, stored);
      failed(await owner.post(`/api/uploads/${session.uploadId}/complete`), status);
      failed(await owner.get(`/api/videos/${session.videoId}`), 404);
    }
  });

  test("a conversion that never finishes fails and can be asked for again", async () => {
    cloud.converted = false;
    service.timing.giveUpMs = 0;
    const session = await announce();
    cloud.videos.set(session.target.fields.public_id, { width: 640, height: 360, bytes: 5000, format: "mp4" });
    okBody(await owner.post(`/api/uploads/${session.uploadId}/complete`), 201);
    const state = async () => okBody(await owner.get(`/api/videos/${session.videoId}`)).processing.state;
    await until(async () => (await state()) === "failed");

    service.timing.giveUpMs = 60_000;
    cloud.converted = true;
    okBody(await owner.post(`/api/videos/${session.videoId}/reprocess`));
    assert.ok(cloud.calls.some((call) => call.path.endsWith("/video/explicit")));
    await until(async () => (await state()) === "ready");
  });
});

describe("profile pictures", () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]);
  const send = (path) => owner.post(`/api/users/me/${path}`).attach("image", png, { filename: "p.png", contentType: "image/png" });

  test("go to Cloudinary as public images, are kept by address, and the old one is deleted", async () => {
    cloud.calls.length = 0;
    const first = okBody(await send("banner")).banner;
    assert.match(first, /^https:\/\/res\.cloudinary\.com\/demo-cloud\/image\/upload\/v1\/yourtube_banner_[a-f0-9]{24}_[a-f0-9]{8}\.png$/);
    const upload = cloud.calls.find((c) => c.path.endsWith("/image/upload"));
    assert.equal(upload.form.type, "upload", "profile pictures are public, unlike videos");
    assert.ok(upload.form.signature);

    cloud.calls.length = 0;
    const second = okBody(await send("banner")).banner;
    assert.notEqual(second, first);
    const removal = cloud.calls.find((c) => c.path.endsWith("/image/destroy"));
    assert.match(removal.form.public_id, /^yourtube_banner_/);
    assert.equal(removal.form.type, "upload");

    cloud.calls.length = 0;
    assert.equal(okBody(await owner.delete("/api/users/me/banner")).banner, undefined);
    assert.ok(cloud.calls.some((c) => c.path.endsWith("/image/destroy")));

    const avatar = okBody(await send("avatar")).image;
    assert.match(avatar, /yourtube_image_/);
    assert.equal(okBody(await (await import("supertest")).default(app.app).get(`/api/users/${owner.user._id}`)).image, avatar);
  });
});
