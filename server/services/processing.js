// Turns an uploaded file into a thumbnail and HLS renditions with FFmpeg, one video at a time.
// The state lives on the video record, so work interrupted by a restart is picked up again.
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { getConfig } from "../config/env.js";
import Video from "../models/Video.js";
import { logger } from "../utils/logger.js";
import { announceQuietly } from "./notifications.js";
import { cloudEnabled, stopAllWatching, stopWatching, watchConversion } from "./cloudinary.js";

const LADDER = [
  { quality: 360, kbps: 800 },
  { quality: 480, kbps: 1400 },
  { quality: 720, kbps: 2800 },
  { quality: 1080, kbps: 5000 },
];
const SEGMENT_SECONDS = 4;
const MAX_ATTEMPTS = 3;
// Only read plain files: a crafted upload must not make FFmpeg fetch anything else.
const SAFE_INPUT = ["-protocol_whitelist", "file,pipe"];

export const videoDir = (videoId) => path.join(getConfig().mediaDir, String(videoId));

const queue = [];
let current = null; // { id, child, cancelled }
let working = Promise.resolve();
let stopped = false;

function run(command, args, onOutput) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    if (current) current.child = child;
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => (onOutput ? onOutput(String(chunk)) : (out += chunk)));
    child.stderr.on("data", (chunk) => (err = (err + chunk).slice(-2000)));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(err.trim() || `exit code ${code}`))));
  });
}

/** MP4/MOV carry "ftyp" (or an older atom name) at byte 4; WebM/MKV start with the EBML mark. */
async function looksLikeVideo(file) {
  const handle = await fs.open(file, "r");
  const { buffer } = await handle.read(Buffer.alloc(12), 0, 12, 0);
  await handle.close();
  return (
    ["ftyp", "moov", "mdat", "wide", "free", "skip"].includes(buffer.toString("ascii", 4, 8)) ||
    buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
  );
}

/** Length and shape of a video, or null if the file is not one we can read. */
export async function probe(file) {
  if (!(await looksLikeVideo(file))) return null;
  let info;
  try {
    const out = await run(getConfig().ffprobePath, ["-v", "error", ...SAFE_INPUT, "-print_format", "json", "-show_format", "-show_streams", file]);
    info = JSON.parse(out);
  } catch (error) {
    if (error.code === "ENOENT") throw error; // ffprobe itself is missing
    return null;
  }
  const stream = info.streams?.find((s) => s.codec_type === "video" && !s.disposition?.attached_pic);
  const duration = Number(info.format?.duration ?? stream?.duration);
  if (!stream?.width || !stream?.height || !(duration > 0)) return null;
  // Phones often store portrait video sideways with a rotation note.
  const rotation = Math.abs(Number(stream.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? 0));
  const [width, height] = rotation % 180 === 90 ? [stream.height, stream.width] : [stream.width, stream.height];
  return { duration, width, height };
}

const even = (n) => Math.max(2, Math.round(n / 2) * 2);

/** The qualities to make: each step up to the original's size, never larger than it. */
export function planRenditions(width, height) {
  const short = Math.min(width, height);
  const steps = LADDER.filter((step) => step.quality <= short);
  if (!steps.length) steps.push({ quality: even(short), kbps: LADDER[0].kbps });
  const scale = (quality) => quality / short;
  return steps.map(({ quality, kbps }) => ({
    quality,
    kbps,
    width: even(width * scale(quality)),
    height: even(height * scale(quality)),
  }));
}

async function encode(source, folder, rendition, duration, onFraction) {
  await fs.mkdir(folder, { recursive: true });
  const { width, height, kbps } = rendition;
  await run(
    getConfig().ffmpegPath,
    [
      "-y", "-nostats", "-progress", "pipe:1", ...SAFE_INPUT, "-i", source,
      "-map", "0:v:0", "-map", "0:a:0?",
      "-vf", `scale=${width}:${height},format=yuv420p`,
      "-c:v", "libx264", "-preset", "veryfast", "-profile:v", "main",
      "-b:v", `${kbps}k`, "-maxrate", `${Math.round(kbps * 1.07)}k`, "-bufsize", `${Math.round(kbps * 1.5)}k`,
      // Key frames at the same moments in every quality, so the player can switch between them.
      "-force_key_frames", `expr:gte(t,n_forced*${SEGMENT_SECONDS})`,
      "-c:a", "aac", "-b:a", "128k", "-ac", "2",
      "-f", "hls", "-hls_time", String(SEGMENT_SECONDS), "-hls_playlist_type", "vod",
      "-hls_segment_filename", path.join(folder, "seg_%03d.ts"),
      path.join(folder, "index.m3u8"),
    ],
    (text) => {
      const time = /out_time_us=(\d+)/.exec(text);
      if (time) onFraction(Math.min(1, Number(time[1]) / 1e6 / duration));
    }
  );
}

const masterPlaylist = (renditions) =>
  ["#EXTM3U", "#EXT-X-VERSION:3"]
    .concat(
      renditions.flatMap((r) => [
        `#EXT-X-STREAM-INF:BANDWIDTH=${(r.kbps + 128) * 1000},RESOLUTION=${r.width}x${r.height}`,
        `${r.quality}/index.m3u8`,
      ])
    )
    .join("\n") + "\n";

async function convert(id) {
  const video = await Video.findById(id).lean();
  if (!video?.media?.source || !["queued", "processing"].includes(video.processing?.state)) return;
  const attempts = (video.processing.attempts ?? 0) + 1;
  const set = (changes) => Video.updateOne({ _id: id }, changes);
  await set({ "processing.state": "processing", "processing.progress": 0, "processing.attempts": attempts, "processing.error": null });

  const dir = videoDir(id);
  const source = path.join(dir, video.media.source);
  try {
    const info = await probe(source);
    if (!info) throw new Error("The file could not be read as a video");

    const at = Math.min(info.duration * 0.1, 5);
    await run(getConfig().ffmpegPath, ["-y", "-ss", at.toFixed(2), ...SAFE_INPUT, "-i", source, "-frames:v", "1", "-vf", "scale=640:-2", "-q:v", "3", path.join(dir, "thumb.jpg")]);

    const renditions = planRenditions(info.width, info.height);
    let shown = 0;
    for (const [index, rendition] of renditions.entries()) {
      await encode(source, path.join(dir, String(rendition.quality)), rendition, info.duration, (fraction) => {
        const percent = Math.floor(((index + fraction) / renditions.length) * 100);
        if (percent < shown + 5) return;
        shown = percent;
        set({ "processing.progress": percent }).catch(() => {});
      });
      if (current.cancelled) return;
    }
    await fs.writeFile(path.join(dir, "master.m3u8"), masterPlaylist(renditions));

    await set({
      duration: Math.round(info.duration * 10) / 10,
      "media.width": info.width,
      "media.height": info.height,
      "media.thumbnail": "thumb.jpg",
      "media.renditions": renditions.map(({ quality, width, height }) => ({ quality, width, height })),
      "processing.state": "ready",
      "processing.progress": 100,
    });
    announceQuietly();
  } catch (error) {
    if (current.cancelled || stopped) return; // deleted, or the server is closing
    logger.error("Video processing failed", { videoId: String(id), error: error.message.slice(-600) });
    await set({
      "processing.state": "failed",
      "processing.error":
        error.code === "ENOENT" ? "Video processing is not available on this server" : "This video could not be processed",
    });
  }
}

async function work() {
  while (queue.length && !stopped) {
    current = { id: queue.shift() };
    try {
      await convert(current.id);
    } catch (error) {
      logger.error("Video processing stopped unexpectedly", { error: error.message });
    }
    // A video deleted while it was being converted leaves nothing behind.
    if (current.cancelled) await fs.rm(videoDir(current.id), { recursive: true, force: true });
    current = null;
  }
}

export function enqueue(videoId) {
  const id = String(videoId);
  if (queue.includes(id) || current?.id === id) return;
  queue.push(id);
  if (queue.length === 1 && !current) working = working.then(work);
}

/** Stops any work on a video that is being removed. */
export function cancelProcessing(videoId) {
  stopWatching(videoId);
  const index = queue.indexOf(String(videoId));
  if (index >= 0) queue.splice(index, 1);
  if (current?.id === String(videoId)) {
    current.cancelled = true;
    current.child?.kill("SIGKILL");
  }
}

/** Queues what a restart interrupted. Something that keeps crashing the server is given up on. */
export async function recoverProcessing() {
  const stuck = { "media.provider": "local", "processing.state": { $in: ["queued", "processing"] } };
  await Video.updateMany(
    { ...stuck, "processing.attempts": { $gte: MAX_ATTEMPTS } },
    { "processing.state": "failed", "processing.error": "Processing was interrupted too many times" }
  );
  for (const { _id } of await Video.find(stuck).select("_id").lean()) enqueue(_id);

  if (!cloudEnabled()) return;
  const waiting = { "media.provider": "cloudinary", "processing.state": "processing" };
  for (const { _id, media } of await Video.find(waiting).select("media").lean()) watchConversion(_id, media.publicId);
}

/** Resolves when the queue is empty. */
export const processingIdle = () => working;

export function stopProcessing() {
  stopped = true;
  stopAllWatching();
  current?.child?.kill("SIGKILL");
}
