import Video from "../models/Video.js";
import { presentEntries } from "../services/feed.js";
import Like from "../models/like.js";
import Dislike from "../models/Dislike.js";
import { ok } from "../utils/http.js";
import { findViewable } from "../services/access.js";
import { notifyQuietly } from "../services/notifications.js";

/** Counts come from the reaction records, so they cannot drift or go negative. */
export async function syncCounts(videoId) {
  const [likes, dislikes] = await Promise.all([
    Like.countDocuments({ videoid: videoId }),
    Dislike.countDocuments({ videoid: videoId }),
  ]);
  await Video.updateOne({ _id: videoId }, { Like: likes, Dislike: dislikes });
  return { likes, dislikes };
}

const toggle = (Mine, Other) => async (req, res) => {
  const { videoId } = req.valid.params;
  const key = { viewer: req.user._id, videoid: videoId };
  const video = await findViewable(videoId, req.user, "_id");

  const removed = await Mine.findOneAndDelete(key);
  if (!removed) {
    await Other.deleteOne(key);
    await Mine.updateOne(key, { $setOnInsert: key }, { upsert: true });
  }

  const counts = await syncCounts(videoId);
  // Only a new like is news; the same person liking again later is not announced twice.
  if (!removed && Mine === Like) {
    notifyQuietly({ user: video.userId ?? video.uploader, type: "like", actor: req.user._id, video: videoId, key: `like:${req.user._id}:${videoId}` });
  }
  return ok(res, {
    ...counts,
    liked: !removed && Mine === Like,
    disliked: !removed && Mine === Dislike,
  });
};

export const toggleLike = toggle(Like, Dislike);
export const toggleDislike = toggle(Dislike, Like);

export const getReactionState = async (req, res) => {
  const key = { viewer: req.user._id, videoid: req.valid.params.videoId };
  const [liked, disliked] = await Promise.all([Like.exists(key), Dislike.exists(key)]);
  return ok(res, { liked: Boolean(liked), disliked: Boolean(disliked) });
};

export const listLiked = async (req, res) => {
  const rows = await Like.find({ viewer: req.user._id })
    .sort({ createdAt: -1 })
    .populate("videoid")
    .lean();
  return ok(res, await presentEntries(rows, req.user));
};
