import History from "../models/history.js";
import Video from "../models/Video.js";
import { ApiError, ok } from "../utils/http.js";

export const recordHistory = async (req, res) => {
  const { videoId } = req.valid.params;
  const key = { viewer: req.user._id, videoid: videoId };
  if (!(await Video.exists({ _id: videoId }))) throw new ApiError(404, "Video not found");
  // Rewatching moves the entry to the top instead of adding a duplicate.
  await History.findOneAndUpdate(key, { $set: { watchedAt: new Date() } }, { upsert: true });
  return ok(res, { recorded: true });
};

export const listHistory = async (req, res) => {
  const rows = await History.find({ viewer: req.user._id })
    .sort({ watchedAt: -1 })
    .populate("videoid")
    .lean();
  return ok(res, rows.filter((row) => row.videoid));
};

export const removeHistoryEntry = async (req, res) => {
  const removed = await History.findOneAndDelete({
    _id: req.valid.params.entryId,
    viewer: req.user._id,
  });
  if (!removed) throw new ApiError(404, "History entry not found");
  return ok(res, { removed: true });
};
