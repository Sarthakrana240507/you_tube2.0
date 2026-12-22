// Uploading in three steps: announce the video, send the file, confirm. The file can be re-sent
// after a failure without filling the details in again.
import fs from "node:fs/promises";
import path from "node:path";
import { getConfig } from "../config/env.js";
import { VIDEO_EXTENSIONS } from "../filehelper/upload.js";
import UploadSession from "../models/UploadSession.js";
import Video from "../models/Video.js";
import { cloudEnabled, storedVideo, uploadTarget, videoPublicId, watchConversion } from "../services/cloudinary.js";
import { presentVideos } from "../services/feed.js";
import { enqueue, probe, videoDir } from "../services/processing.js";
import { deleteVideo } from "../services/videos.js";
import { ApiError, ok } from "../utils/http.js";
import { logger } from "../utils/logger.js";

const OPEN_UPLOADS = 5;
const LIFETIME = 24 * 60 * 60 * 1000;

export const createSession = async (req, res) => {
  const { fileName, size, publish, ...details } = req.valid.body;
  const { maxUploadBytes } = getConfig();
  const extension = path.extname(fileName).toLowerCase();
  if (!VIDEO_EXTENSIONS.includes(extension)) throw new ApiError(415, "Please upload an MP4, WebM, MOV or MKV video");
  if (size > maxUploadBytes) throw new ApiError(413, `The file is larger than ${Math.floor(maxUploadBytes / 1024 / 1024)} MB`);
  if ((await UploadSession.countDocuments({ owner: req.user._id })) >= OPEN_UPLOADS) {
    throw new ApiError(429, "Finish or cancel your other uploads first");
  }

  const video = await Video.create({
    ...details,
    commentsEnabled: details.commentsEnabled ?? req.user.commentsOnByDefault !== false,
    videochanel: req.user.channelname,
    uploader: String(req.user._id),
    userId: req.user._id,
    filename: fileName,
    status: publish ? "published" : "draft",
    publishedAt: publish ? new Date() : undefined,
    processing: { state: "uploading" },
  });
  const provider = cloudEnabled() ? "cloudinary" : "local";
  video.media = { provider, publicId: provider === "cloudinary" ? videoPublicId(video._id) : undefined };
  await video.save();
  const session = await UploadSession.create({
    owner: req.user._id,
    videoid: video._id,
    provider,
    extension,
    size,
    expiresAt: new Date(Date.now() + LIFETIME),
  });
  // A local address is relative to the API. The cloud store gives its own, with signed fields.
  let target = { url: `/uploads/${session._id}/file` };
  if (provider === "cloudinary") {
    try {
      target = await uploadTarget(video._id);
    } catch (error) {
      await deleteVideo(video);
      logger.error("Could not prepare a cloud upload", { error: error.message });
      throw new ApiError(503, "Video storage is not available right now");
    }
  }
  return ok(res, { uploadId: session._id, videoId: video._id, target }, 201);
};

async function ownSession(req) {
  const session = await UploadSession.findOne({ _id: req.valid.params.id, owner: req.user._id });
  if (!session) throw new ApiError(404, "Upload not found. It may have expired.");
  return session;
}

/** Runs before the file is accepted, so that nobody can store files without an open upload. */
export const requireSession = async (req, res, next) => {
  try {
    req.uploadSession = await ownSession(req);
    if (req.uploadSession.provider !== "local") throw new ApiError(409, "This upload goes to cloud storage");
    next();
  } catch (error) {
    next(error);
  }
};

export const receiveFile = async (req, res) => {
  const session = req.uploadSession;
  if (!req.file) throw new ApiError(400, "Choose a video file to upload");
  const dir = videoDir(session.videoid);
  await fs.mkdir(dir, { recursive: true });
  const source = `source${session.extension}`;
  await fs.rename(req.file.path, path.join(dir, source));
  await Video.updateOne({ _id: session.videoid }, { "media.source": source, filesize: String(req.file.size) });
  session.received = true;
  await session.save();
  return ok(res, { received: true });
};

/** The browser sent the file to Cloudinary, so what arrived is asked for there. */
async function completeCloudUpload(req, res, session, video) {
  let stored;
  try {
    stored = await storedVideo(video.media.publicId);
  } catch (error) {
    logger.error("Could not check a cloud upload", { error: error.message });
    throw new ApiError(503, "Video storage is not available right now");
  }
  if (!stored) throw new ApiError(409, "The file has not arrived yet");
  const refuse = async (status, message) => {
    await deleteVideo(video);
    throw new ApiError(status, message);
  };
  if (!stored.width || !stored.height) await refuse(415, "This file is not a video we can read");
  if (stored.bytes > getConfig().maxUploadBytes) await refuse(413, "The file is larger than allowed");

  video.duration = Math.round((stored.duration ?? 0) * 10) / 10 || undefined;
  video.filesize = String(stored.bytes);
  video.media.source = stored.format;
  video.media.width = stored.width;
  video.media.height = stored.height;
  video.processing = { state: "processing", attempts: 1 };
  await video.save();
  await session.deleteOne();
  watchConversion(video._id, video.media.publicId);
  const [shown] = await presentVideos([video.toObject()], req.user);
  return ok(res, shown, 201);
}

export const completeUpload = async (req, res) => {
  const session = await ownSession(req);
  const video = await Video.findById(session.videoid);
  if (!video) throw new ApiError(404, "Video not found");
  if (session.provider === "cloudinary") return completeCloudUpload(req, res, session, video);
  if (!session.received) throw new ApiError(409, "The file has not arrived yet");

  let info;
  try {
    info = await probe(path.join(videoDir(video._id), video.media.source));
  } catch {
    throw new ApiError(503, "Video processing is not available on this server");
  }
  if (!info) {
    await deleteVideo(video);
    throw new ApiError(415, "This file is not a video we can read");
  }

  video.duration = Math.round(info.duration * 10) / 10;
  video.processing = { state: "queued", progress: 0, attempts: 0 };
  await video.save();
  await session.deleteOne();
  enqueue(video._id);
  const [shown] = await presentVideos([video.toObject()], req.user);
  return ok(res, shown, 201);
};

export const cancelSession = async (req, res) => {
  const session = await ownSession(req);
  const video = await Video.findById(session.videoid).lean();
  if (video) await deleteVideo(video);
  await session.deleteOne();
  return ok(res, { cancelled: true });
};
