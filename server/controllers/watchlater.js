import WatchLater from "../models/watchlater.js";
import Video from "../models/Video.js";
import { presentEntries } from "../services/feed.js";
import { ApiError, ok } from "../utils/http.js";

export const toggleWatchLater = async (req, res) => {
  const { videoId } = req.valid.params;
  const key = { viewer: req.user._id, videoid: videoId };
  if (await WatchLater.findOneAndDelete(key)) return ok(res, { saved: false });
  if (!(await Video.exists({ _id: videoId }))) throw new ApiError(404, "Video not found");
  await WatchLater.updateOne(key, { $setOnInsert: key }, { upsert: true });
  return ok(res, { saved: true });
};

export const getWatchLaterState = async (req, res) => {
  const saved = await WatchLater.exists({
    viewer: req.user._id,
    videoid: req.valid.params.videoId,
  });
  return ok(res, { saved: Boolean(saved) });
};

export const listWatchLater = async (req, res) => {
  const rows = await WatchLater.find({ viewer: req.user._id })
    .sort({ createdAt: -1 })
    .populate("videoid")
    .lean();
  return ok(res, await presentEntries(rows));
};
