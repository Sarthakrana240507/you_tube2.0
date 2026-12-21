import { createHmac, timingSafeEqual } from "node:crypto";
import { getConfig } from "../config/env.js";
import { cloudinaryUrls } from "./cloudinary.js";

const HOUR = 60 * 60;
const LIFETIME = 6 * HOUR;

const sign = (videoId, expires) =>
  createHmac("sha256", getConfig().jwtSecret).update(`media:${videoId}:${expires}`).digest("base64url");

/**
 * Lets one video's files be fetched for a few hours. Rounded to the hour so that addresses stay
 * the same for a while and the browser can cache them.
 */
export function mediaToken(videoId) {
  const expires = Math.ceil(Date.now() / 1000 / HOUR) * HOUR + LIFETIME;
  return `${expires}.${sign(videoId, expires)}`;
}

export function validMediaToken(token, videoId) {
  const [expires, signature = ""] = String(token).split(".");
  if (!(Number(expires) > Date.now() / 1000)) return false;
  const expected = Buffer.from(sign(videoId, Number(expires)));
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Addresses of a stored video. Local ones are paths on the API server, cloud ones are complete. */
export function mediaUrls(video) {
  const { media } = video;
  if (!media?.provider) return null;
  if (media.provider === "cloudinary") return cloudinaryUrls(video);

  const base = `/media/${mediaToken(String(video._id))}/${video._id}`;
  const picture = media.customThumbnail || media.thumbnail;
  return {
    thumbnail: picture ? `${base}/${picture}` : undefined,
    hls: media.renditions?.length ? `${base}/master.m3u8` : undefined,
    download: media.source ? `${base}/${media.source}?download=1` : undefined,
  };
}
