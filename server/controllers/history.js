import History from "../models/history.js";
import users from "../models/Auth.js";
import { presentEntries } from "../services/feed.js";
import { ApiError, ok } from "../utils/http.js";
import { findViewable } from "../services/access.js";

export const recordHistory = async (req, res) => {
  const { videoId } = req.valid.params;
  const key = { viewer: req.user._id, videoid: videoId };
  await findViewable(videoId, req.user, "_id");
  // While history is paused nothing is added.
  if (req.user.historyPaused) return ok(res, { recorded: false, paused: true });
  // Rewatching moves the entry to the top instead of adding a duplicate.
  await History.findOneAndUpdate(key, { $set: { watchedAt: new Date() } }, { upsert: true });
  return ok(res, { recorded: true });
};

export const listHistory = async (req, res) => {
  const rows = await History.find({ viewer: req.user._id })
    .sort({ watchedAt: -1 })
    .limit(req.valid.query.limit ?? 0)
    .populate("videoid")
    .lean();
  return ok(res, await presentEntries(rows, req.user));
};

export const removeHistoryEntry = async (req, res) => {
  const removed = await History.findOneAndDelete({
    _id: req.valid.params.entryId,
    viewer: req.user._id,
  });
  if (!removed) throw new ApiError(404, "History entry not found");
  return ok(res, { removed: true });
};

/** Clears the whole history. Videos can be watched again and will be added again. */
export const clearHistory = async (req, res) => {
  const done = await History.deleteMany({ viewer: req.user._id });
  return ok(res, { removed: done.deletedCount });
};

export const getHistorySettings = async (req, res) => ok(res, { paused: Boolean(req.user.historyPaused) });

export const setHistorySettings = async (req, res) => {
  await users.updateOne({ _id: req.user._id }, { historyPaused: req.valid.body.paused });
  return ok(res, { paused: req.valid.body.paused });
};
