// Cloud storage and conversion. With CLOUDINARY_URL set, the browser sends new videos straight to
// Cloudinary, which builds the HLS qualities; this server only signs requests and follows along.
// Videos are stored as "authenticated" assets: every delivery address needs a signature.
import { createHash, randomUUID } from "node:crypto";
import { getConfig } from "../config/env.js";
import Video from "../models/Video.js";
import { logger } from "../utils/logger.js";
import { announceQuietly } from "./notifications.js";

export const PROFILE = "yourtube_hls";
const DELIVERY = "authenticated";
const EAGER = `sp_${PROFILE}/m3u8`;
// Each level fits a square as wide as its 16:9 frame, so portrait videos get the same levels as
// widescreen ones (640x360 and 360x640 are both 360p). Nothing is ever enlarged.
const LADDER = [
  { side: 640, bitRate: "800k" },
  { side: 854, bitRate: "1400k" },
  { side: 1280, bitRate: "2800k" },
  { side: 1920, bitRate: "5000k" },
];

/** How often a conversion is checked, and when it is given up on. */
export const timing = { firstMs: 5000, laterMs: 20_000, giveUpMs: 45 * 60_000 };

const account = () => getConfig().cloudinary;
export const cloudEnabled = () => Boolean(account());
export const videoPublicId = (videoId) => `yourtube_${videoId}`;

const api = (path) => `https://api.cloudinary.com/v1_1/${account().cloudName}${path}`;

/** Cloudinary's request signature: sorted parameters followed by the secret. */
export function signParams(params, secret) {
  const text = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return createHash("sha1").update(text + secret).digest("hex");
}

function signed(params) {
  const { apiKey, apiSecret } = account();
  const all = { ...params, timestamp: Math.floor(Date.now() / 1000) };
  return { ...all, api_key: apiKey, signature: signParams(all, apiSecret) };
}

async function call(path, { params, file, admin, method = "POST", json } = {}) {
  const options = { method, signal: AbortSignal.timeout(30_000), headers: {} };
  if (admin) {
    const { apiKey, apiSecret } = account();
    options.headers.Authorization = `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString("base64")}`;
  }
  if (params) {
    const body = new FormData();
    for (const [key, value] of Object.entries(signed(params))) body.append(key, String(value));
    if (file) body.append("file", new Blob([file]));
    options.body = body;
  }
  if (json) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(json);
  }
  const response = await fetch(api(path), options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error?.message || `Cloudinary answered ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return data;
}

let profileReady;
/** The streaming profile that decides which qualities are made: kept the way this code describes it. */
function ensureProfile() {
  const profile = {
    display_name: "YourTube HLS",
    representations: JSON.stringify(
      LADDER.map(({ side, bitRate }) => ({ transformation: `c_limit,w_${side},h_${side},br_${bitRate}` }))
    ),
  };
  profileReady ??= (async () => {
    try {
      await call(`/streaming_profiles/${PROFILE}`, { admin: true, method: "PUT", json: profile });
    } catch (error) {
      if (error.status !== 404) throw error;
      await call("/streaming_profiles", { admin: true, json: { name: PROFILE, ...profile } });
    }
  })().catch((error) => {
    profileReady = undefined;
    throw error;
  });
  return profileReady;
}

/** Where the browser should send the file, and the signed fields to send with it. */
export async function uploadTarget(videoId) {
  await ensureProfile();
  return {
    url: api("/video/upload"),
    fields: signed({
      public_id: videoPublicId(videoId),
      type: DELIVERY,
      eager: EAGER,
      eager_async: "true",
      // A signed request cannot be used to swap the file after it has been accepted.
      overwrite: "false",
    }),
  };
}

/** What Cloudinary holds for a video, or null when nothing arrived. */
export async function storedVideo(publicId) {
  try {
    return await call(`/resources/video/${DELIVERY}/${publicId}?media_metadata=true`, { admin: true, method: "GET" });
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}

/** A delivery address signed with the account secret. */
export function deliveryUrl(publicId, { kind = "video", transformation = "", extension }) {
  const { cloudName, apiSecret } = account();
  const path = [transformation, `${publicId}.${extension}`].filter(Boolean).join("/");
  const signature = createHash("sha1").update(path + apiSecret).digest("base64url").slice(0, 8);
  return `https://res.cloudinary.com/${cloudName}/${kind}/${DELIVERY}/s--${signature}--/${path}`;
}

const playlistUrl = (publicId) => deliveryUrl(publicId, { transformation: `sp_${PROFILE}`, extension: "m3u8" });

export function cloudinaryUrls({ media, processing }) {
  if (!account() || !media.publicId) return null;
  const uploaded = processing?.state !== "uploading";
  let thumbnail;
  if (media.customThumbnail) {
    const [publicId, extension] = media.customThumbnail.split(".");
    thumbnail = deliveryUrl(publicId, { kind: "image", transformation: "c_limit,w_640", extension });
  } else if (uploaded) {
    thumbnail = deliveryUrl(media.publicId, { transformation: "c_limit,so_auto,w_640", extension: "jpg" });
  }
  return {
    thumbnail,
    hls: media.renditions?.length ? playlistUrl(media.publicId) : undefined,
    download: uploaded && media.source ? deliveryUrl(media.publicId, { transformation: "fl_attachment", extension: media.source }) : undefined,
  };
}

/** Stores a custom thumbnail and returns the name kept on the video. */
export async function storeImage(videoId, buffer, extension) {
  const publicId = `yourtube_thumb_${videoId}_${randomUUID().slice(0, 8)}`;
  await call("/image/upload", { params: { public_id: publicId, type: DELIVERY }, file: buffer });
  return `${publicId}${extension}`;
}

/** Profile pictures and banners are public by nature: stored as ordinary images, kept by their web address. */
export async function storeProfileImage(ownerId, kind, buffer) {
  const publicId = `yourtube_${kind}_${ownerId}_${randomUUID().slice(0, 8)}`;
  const data = await call("/image/upload", { params: { public_id: publicId, type: "upload" }, file: buffer });
  if (!data.secure_url) throw new Error("Cloudinary did not return an address");
  return data.secure_url;
}

/** Deletes a profile image stored by storeProfileImage, given its address. Other addresses are ignored. */
export async function forgetProfileImage(url) {
  const name = account() && /^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/(?:v\d+\/)?(yourtube_[^.]+)/.exec(url ?? "");
  if (name) await destroy(name[1], "image", "upload");
}

/** Deletes a stored file. A failure is logged: it must not keep the video on the website. */
export async function destroy(publicId, kind = "video", type = DELIVERY) {
  if (!account() || !publicId) return;
  try {
    await call(`/${kind}/destroy`, { params: { public_id: publicId.split(".")[0], type, invalidate: "true" } });
  } catch (error) {
    logger.error("Could not delete a file from Cloudinary", { publicId, error: error.message });
  }
}

/** The qualities listed in a master playlist: what was really made, not what was asked for. */
export function playlistRenditions(playlist) {
  const found = new Map();
  for (const [, width, height] of playlist.matchAll(/RESOLUTION=(\d+)x(\d+)/g)) {
    const quality = Math.min(Number(width), Number(height));
    found.set(quality, { quality, width: Number(width), height: Number(height) });
  }
  return [...found.values()].sort((a, b) => a.quality - b.quality);
}

const watching = new Map();

export function stopWatching(videoId) {
  clearTimeout(watching.get(String(videoId)));
  watching.delete(String(videoId));
}

export function stopAllWatching() {
  for (const id of [...watching.keys()]) stopWatching(id);
}

/** Checks until Cloudinary has finished the qualities, then marks the video as ready. */
export function watchConversion(videoId, publicId, started = Date.now()) {
  const id = String(videoId);
  if (watching.has(id)) return;
  const fail = (message) =>
    Video.updateOne({ _id: id }, { "processing.state": "failed", "processing.error": message });

  const check = async () => {
    let status;
    try {
      const response = await fetch(playlistUrl(publicId), { signal: AbortSignal.timeout(30_000) });
      status = response.status;
      const renditions = response.ok ? playlistRenditions(await response.text()) : [];
      if (!watching.has(id)) return; // deleted or shutting down meanwhile
      if (renditions.length) {
        stopWatching(id);
        await Video.updateOne(
          { _id: id },
          { "media.renditions": renditions, "processing.state": "ready", "processing.progress": 100 }
        );
        announceQuietly();
        return;
      }
    } catch (error) {
      logger.warn("Could not check a conversion", { videoId: id, error: error.message });
    }
    if (!watching.has(id)) return;
    if (Date.now() - started > timing.giveUpMs) {
      stopWatching(id);
      logger.error("Cloud conversion did not finish", { videoId: id, status });
      await fail("This video could not be processed");
      return;
    }
    schedule(Date.now() - started < 60_000 ? timing.firstMs : timing.laterMs);
  };

  const schedule = (delay) => {
    const timer = setTimeout(() => check().catch((error) => logger.error("Conversion check failed", { error: error.message })), delay);
    timer.unref();
    watching.set(id, timer);
  };
  schedule(timing.firstMs);
}

/** Asks Cloudinary to make the qualities again for a video it already holds. */
export async function convertAgain(videoId, publicId) {
  await ensureProfile();
  await call("/video/explicit", { params: { public_id: publicId, type: DELIVERY, eager: EAGER, eager_async: "true" } });
  watchConversion(videoId, publicId);
}
