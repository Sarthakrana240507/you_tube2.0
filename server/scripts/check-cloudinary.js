// Checks the Cloudinary account in CLOUDINARY_URL from end to end: upload, convert, play, delete.
// Uploads a few seconds of test picture and removes it again. Run: npm run check:cloudinary
// A frame size can be given, such as `-- 720x1280` for a portrait video.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getConfig } from "../config/env.js";
import * as cloud from "../services/cloudinary.js";

if (!getConfig().cloudinary) {
  console.error("CLOUDINARY_URL is not set");
  process.exit(1);
}

let failures = 0;
const check = (label, passed, detail = "") => {
  if (!passed) failures += 1;
  console.log(`${passed ? "ok  " : "FAIL"} ${label}${detail ? ` (${detail})` : ""}`);
};
const status = async (url) => {
  const response = await fetch(url);
  await response.arrayBuffer();
  return response.status;
};

const size = process.argv[2] ?? "1280x720";
const id = `check${randomBytes(6).toString("hex")}`;
const publicId = cloud.videoPublicId(id);
const clip = path.join(os.tmpdir(), `${id}.mp4`);
let image;
let profile;
try {
  execFileSync("ffmpeg", [
    "-y", "-loglevel", "error",
    "-f", "lavfi", "-i", `testsrc=size=${size}:rate=24:duration=4`,
    "-f", "lavfi", "-i", "sine=duration=4",
    "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", clip,
  ]);

  const target = await cloud.uploadTarget(id);
  check("streaming profile ready and upload signed", true);
  const form = new FormData();
  for (const [name, value] of Object.entries(target.fields)) form.append(name, String(value));
  form.append("file", new Blob([fs.readFileSync(clip)]), "clip.mp4");
  const uploaded = await fetch(target.url, { method: "POST", body: form });
  const answer = await uploaded.json();
  check("direct upload accepted", uploaded.ok, answer.error?.message ?? `HTTP ${uploaded.status}`);
  if (!uploaded.ok) throw new Error("Nothing to check further");

  const stored = await cloud.storedVideo(publicId);
  check("video details readable", Boolean(stored?.width && stored?.duration), `${stored?.width}x${stored?.height}, ${stored?.duration}s`);

  const master = cloud.deliveryUrl(publicId, { transformation: `sp_${cloud.PROFILE}`, extension: "m3u8" });
  let response;
  let playlist = "";
  for (let i = 0; i < 40; i += 1) {
    response = await fetch(master);
    playlist = await response.text();
    if (response.ok && cloud.playlistRenditions(playlist).length) break;
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
  const qualities = cloud.playlistRenditions(playlist).map((r) => r.quality);
  check("signed master playlist", qualities.length > 0, `HTTP ${response.status}, qualities ${qualities.join(", ") || "none"}, ${response.headers.get("x-cld-error") ?? ""}`);

  const lines = (text) => text.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  if (qualities.length) {
    const childUrl = new URL(lines(playlist)[0], master);
    const child = await fetch(childUrl);
    const childText = await child.text();
    check("quality playlist opens", child.ok, `HTTP ${child.status}`);
    const segment = lines(childText)[0] ?? /URI="([^"]+)"/.exec(childText)?.[1];
    if (segment) {
      const code = await status(new URL(segment, childUrl));
      check("video segment downloads", code === 200 || code === 206, `HTTP ${code}`);
    } else {
      check("video segment downloads", false, "no segment listed");
    }
  }

  const unsigned = await status(master.replace(/s--[^/]+--\//, ""));
  check("address without signature is refused", unsigned >= 400, `HTTP ${unsigned}`);

  const urls = cloud.cloudinaryUrls({ media: { publicId, source: stored.format, renditions: [{}] }, processing: { state: "ready" } });
  check("thumbnail", (await status(urls.thumbnail)) === 200);
  check("download", (await status(urls.download)) === 200);

  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==", "base64");
  image = await cloud.storeImage(id, png, ".png");
  const custom = cloud.cloudinaryUrls({ media: { publicId, customThumbnail: image }, processing: { state: "ready" } });
  check("custom thumbnail", (await status(custom.thumbnail)) === 200);

  // Profile pictures and banners are public images that can be shown without a signature.
  profile = await cloud.storeProfileImage(id, "banner", png);
  check("profile image address", /^https:\/\/res\.cloudinary\.com\//.test(profile), profile.replace(/\/v\d+\/.*/, "/…"));
  check("profile image shows without a signature", (await status(profile)) === 200);
} catch (error) {
  check("check ran to the end", false, error.message);
} finally {
  await cloud.destroy(publicId);
  await cloud.destroy(image, "image");
  if (profile) {
    await cloud.forgetProfileImage(profile);
    // Networks keep copies of pictures for a while after deletion, so give the removal time to spread.
    let gone = false;
    for (let attempt = 0; attempt < 12 && !gone; attempt += 1) {
      if (attempt) await new Promise((resolve) => setTimeout(resolve, 5000));
      gone = (await status(profile)) === 404;
    }
    check("profile image deleted", gone);
  }
  check("test files deleted", (await cloud.storedVideo(publicId).catch(() => "unknown")) === null);
  fs.rmSync(clip, { force: true });
}
console.log(failures ? `${failures} check(s) failed` : "All checks passed");
process.exit(failures ? 1 : 0);
