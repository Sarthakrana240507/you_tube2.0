// A creator's own videos: list, details, edit, thumbnail, reprocess and delete.
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import Comment from "../models/Comment.js";
import PlaylistItem from "../models/PlaylistItem.js";
import Video from "../models/Video.js";
import { announceQuietly } from "../services/notifications.js";
import { convertAgain, destroy, storeImage } from "../services/cloudinary.js";
import { isManager } from "../services/access.js";
import { presentVideos } from "../services/feed.js";
import { enqueue, videoDir } from "../services/processing.js";
import { deleteVideo } from "../services/videos.js";
import { ApiError, ok } from "../utils/http.js";
import { imageExtension } from "../utils/images.js";
import { logger } from "../utils/logger.js";

async function withStats(videos, viewer) {
  const ids = videos.map((video) => video._id);
  const count = async (Model, field) =>
    new Map(
      (await Model.aggregate([{ $match: { [field]: { $in: ids } } }, { $group: { _id: `$${field}`, n: { $sum: 1 } } }])).map(
        (row) => [String(row._id), row.n]
      )
    );
  const [comments, saves] = await Promise.all([count(Comment, "videoId"), count(PlaylistItem, "videoid")]);
  const shown = await presentVideos(videos, viewer);
  return shown.map((video) => ({
    ...video,
    commentCount: comments.get(String(video._id)) ?? 0,
    playlistCount: saves.get(String(video._id)) ?? 0,
  }));
}

/** The video, if the signed-in user may change it. */
async function managed(req) {
  const video = await Video.findById(req.valid.params.id);
  if (!video || !isManager(video, req.user)) throw new ApiError(404, "Video not found");
  return video;
}

const respond = async (res, video, user) => ok(res, (await withStats([video.toObject()], user))[0]);

export const listMine = async (req, res) => {
  const videos = await Video.find({ $or: [{ userId: req.user._id }, { uploader: String(req.user._id) }] })
    .sort({ createdAt: -1 })
    .limit(200)
    .lean();
  return ok(res, await withStats(videos, req.user));
};

export const getMine = async (req, res) => respond(res, await managed(req), req.user);

export const updateVideo = async (req, res) => {
  const video = await managed(req);
  const { status, publishAt, ...details } = req.valid.body;
  video.set(details);

  if (status === "scheduled") {
    if (!publishAt || new Date(publishAt) <= new Date()) throw new ApiError(400, "Choose a time in the future");
    video.set({ status, publishAt: new Date(publishAt), publishedAt: new Date(publishAt) });
  } else if (status === "published") {
    // Keeps the first publication date when an already public video is saved again.
    const alreadyOut = video.status === "published" && video.publishedAt;
    video.set({ status, publishAt: undefined, publishedAt: alreadyOut ? video.publishedAt : new Date() });
  } else if (status === "draft") {
    video.set({ status, publishAt: undefined, publishedAt: undefined });
  }

  await video.save();
  announceQuietly();
  return respond(res, video, req.user);
};

export const removeVideo = async (req, res) => {
  await deleteVideo(await managed(req));
  return ok(res, { deleted: true });
};

async function dropThumbnail(video) {
  const name = video.media?.customThumbnail;
  if (!name) return;
  if (video.media.provider === "cloudinary") await destroy(name, "image");
  else await fs.rm(path.join(videoDir(video._id), path.basename(name)), { force: true });
}

/** Keeps the image wherever the video itself is kept. */
async function saveThumbnail(video, buffer, extension) {
  if (video.media?.provider === "cloudinary") {
    try {
      return await storeImage(video._id, buffer, extension);
    } catch (error) {
      logger.error("Could not store a thumbnail", { error: error.message });
      throw new ApiError(503, "Image storage is not available right now");
    }
  }
  const name = `custom-${randomUUID()}${extension}`;
  await fs.mkdir(videoDir(video._id), { recursive: true });
  await fs.writeFile(path.join(videoDir(video._id), name), buffer);
  return name;
}

export const setThumbnail = async (req, res) => {
  const extension = req.file && imageExtension(req.file.buffer);
  if (!extension) throw new ApiError(415, "Please upload a JPEG, PNG or WebP image");
  const video = await managed(req);
  const name = await saveThumbnail(video, req.file.buffer, extension);
  await dropThumbnail(video);
  video.set({ "media.provider": video.media?.provider ?? "local", "media.customThumbnail": name });
  await video.save();
  return respond(res, video, req.user);
};

export const removeThumbnail = async (req, res) => {
  const video = await managed(req);
  await dropThumbnail(video);
  video.set({ "media.customThumbnail": undefined });
  await video.save();
  return respond(res, video, req.user);
};

export const reprocess = async (req, res) => {
  const video = await managed(req);
  if (video.processing?.state !== "failed") throw new ApiError(409, "Only a failed video can be processed again");
  if (video.media?.provider === "cloudinary") {
    try {
      await convertAgain(video._id, video.media.publicId);
    } catch (error) {
      logger.error("Could not restart a conversion", { error: error.message });
      throw new ApiError(503, "Video processing is not available right now");
    }
    video.set({ processing: { state: "processing", attempts: (video.processing.attempts ?? 0) + 1 } });
    await video.save();
  } else {
    video.set({ processing: { state: "queued", progress: 0, attempts: 0 } });
    await video.save();
    enqueue(video._id);
  }
  return respond(res, video, req.user);
};
