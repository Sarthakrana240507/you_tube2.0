import users from "../models/Auth.js";
import Video from "../models/Video.js";
import { ApiError, ok } from "../utils/http.js";

export const recordDownload = async (req, res) => {
  const { videoId } = req.valid.params;
  const user = req.user;
  if (!(await Video.exists({ _id: videoId }))) throw new ApiError(404, "Video not found");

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
  return ok(res, user.downloads.filter(Boolean));
};
