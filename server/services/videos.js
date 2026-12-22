// Removing videos and abandoned uploads, with everything that belongs to them.
import fs from "node:fs/promises";
import path from "node:path";
import { getConfig } from "../config/env.js";
import users from "../models/Auth.js";
import Caption from "../models/Caption.js";
import Comment from "../models/Comment.js";
import Dislike from "../models/Dislike.js";
import History from "../models/history.js";
import Like from "../models/like.js";
import PlaylistItem from "../models/PlaylistItem.js";
import Report from "../models/Report.js";
import UploadSession from "../models/UploadSession.js";
import Video from "../models/Video.js";
import Notification from "../models/Notification.js";
import ViewLog from "../models/ViewLog.js";
import VideoDaily from "../models/VideoDaily.js";
import CommentReport from "../models/CommentReport.js";
import WatchLater from "../models/watchlater.js";
import { destroy } from "./cloudinary.js";
import { cancelProcessing, videoDir } from "./processing.js";

const DAY = 24 * 60 * 60 * 1000;

export async function deleteVideo(video) {
  const id = video._id;
  cancelProcessing(id);
  await Promise.all([
    Comment.deleteMany({ videoId: id }),
    Notification.deleteMany({ video: id }),
    ...[Like, Dislike, WatchLater, History, PlaylistItem, Report, CommentReport, UploadSession, Caption, ViewLog, VideoDaily].map((Model) => Model.deleteMany({ videoid: id })),
    users.updateMany({ downloads: id }, { $pull: { downloads: id } }),
  ]);
  await Video.deleteOne({ _id: id });
  await fs.rm(videoDir(id), { recursive: true, force: true });
  if (video.media?.provider === "cloudinary") {
    await destroy(video.media.publicId);
    await destroy(video.media.customThumbnail, "image");
  }
  // Files from before Phase 3 sit directly in the uploads folder.
  if (video.filepath?.startsWith("uploads/")) {
    await fs.rm(path.join(getConfig().uploadDir, path.basename(video.filepath)), { force: true });
  }
}

/** Removes uploads that were started and never finished. */
export async function cleanupUploads(now = new Date()) {
  const expired = await UploadSession.find({ expiresAt: { $lte: now } }).lean();
  for (const session of expired) {
    const video = await Video.findOne({ _id: session.videoid, "processing.state": "uploading" }).lean();
    if (video) await deleteVideo(video);
    await UploadSession.deleteOne({ _id: session._id });
  }

  const incoming = path.join(getConfig().mediaDir, ".incoming");
  for (const name of await fs.readdir(incoming).catch(() => [])) {
    const file = path.join(incoming, name);
    const { mtimeMs } = await fs.stat(file);
    if (now - mtimeMs > DAY) await fs.rm(file, { force: true });
  }
  return expired.length;
}
