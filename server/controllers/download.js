import users from "../models/Auth.js";
import { presentVideos } from "../services/feed.js";
import { ApiError, ok } from "../utils/http.js";
import { canView, findViewable } from "../services/access.js";

export const recordDownload = async (req, res) => {
  const { videoId } = req.valid.params;
  const user = req.user;
  await findViewable(videoId, user, "_id");

  const now = new Date();
  if (!user.isPremium && user.lastDownload?.toDateString() === now.toDateString()) {
    throw new ApiError(403, "You can only download 1 video per day. Buy Premium for unlimited downloads.", "DOWNLOAD_LIMIT");
  }

  user.downloads.addToSet(videoId);
  user.lastDownload = now;
  await user.save();
  return ok(res, { downloads: user.downloads, lastDownload: user.lastDownload });
};

export const listDownloads = async (req, res) => {
  const user = await users.findById(req.user._id).populate("downloads").lean();
  const videos = user.downloads.filter((video) => video && canView(video, req.user));
  return ok(res, await presentVideos(videos, req.user));
};
