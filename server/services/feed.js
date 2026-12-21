import mongoose from "mongoose";
import History from "../models/history.js";
import Like from "../models/like.js";
import Video from "../models/Video.js";

const CHANNEL_FIELDS = "channelname name image verified";
const HOUR = 60 * 60 * 1000;

/** Turns stored records into what the website shows. Never includes private account fields. */
export async function presentVideos(videos) {
  await Video.populate(videos, { path: "userId", select: CHANNEL_FIELDS });
  return videos.map(({ userId, score, ...video }) => {
    // Older records were saved with stray quotes around the URL.
    if (video.videoUrl) video.videoUrl = video.videoUrl.replace(/"/g, "").trim();
    if (userId?._id) {
      video.channel = {
        _id: userId._id,
        name: userId.channelname || userId.name,
        image: userId.image,
        verified: Boolean(userId.verified),
      };
    }
    return video;
  });
}

/** Library entries ({ videoid: video }) shown with the same channel details as feed cards. */
export async function presentEntries(rows) {
  const present = rows.filter((row) => row.videoid);
  const shown = await presentVideos(present.map((row) => row.videoid));
  return present.map((row, i) => ({ ...row, videoid: shown[i] }));
}

const oneIf = (condition, points) => ({ $cond: [condition, points, 0] });
const views = { $ifNull: ["$views", 0] };
const popularity = { $log10: { $add: [views, 1] } };
const hoursOld = (now) => ({ $max: [0, { $divide: [{ $subtract: [now, "$createdAt"] }, HOUR] }] });

/** What someone has watched and liked, used to rank their recommendations. */
async function tasteOf(viewer) {
  const [watched, liked] = await Promise.all([
    History.find({ viewer }).sort({ watchedAt: -1 }).limit(100).select("videoid").lean(),
    Like.find({ viewer }).sort({ createdAt: -1 }).limit(100).select("videoid").lean(),
  ]);
  const ids = [...watched, ...liked].map((row) => row.videoid);
  const seen = await Video.find({ _id: { $in: ids } }).select("category uploader").lean();

  const counts = new Map();
  for (const video of seen) {
    if (video.category && video.category !== "other") counts.set(video.category, (counts.get(video.category) || 0) + 1);
  }
  return {
    categories: [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name]) => name),
    channels: [...new Set(seen.map((video) => video.uploader).filter(Boolean))],
    watched: watched.map((row) => row.videoid),
  };
}

/** Each ordering is a score; newer videos win ties. */
const scores = {
  recent: () => 0,
  popular: () => ({ $add: [views, { $multiply: [2, { $ifNull: ["$Like", 0] }] }] }),
  // Engagement that fades as a video ages.
  trending: ({ now }) => ({
    $divide: [
      { $add: [views, { $multiply: [3, { $ifNull: ["$Like", 0] }] }, 1] },
      { $pow: [{ $add: [hoursOld(now), 2] }, 1.5] },
    ],
  }),
  // Favourite categories and channels first, already watched videos last.
  recommended: ({ now, taste }) => ({
    $add: [
      oneIf({ $in: ["$category", taste.categories] }, 3),
      oneIf({ $in: ["$uploader", taste.channels] }, 2),
      popularity,
      { $divide: [2, { $add: [1, { $divide: [hoursOld(now), 24 * 7] }] }] },
      oneIf({ $in: ["$_id", taste.watched] }, -10),
    ],
  }),
  related: ({ source }) => ({
    $add: [
      oneIf({ $and: [{ $ne: [source.category ?? "other", "other"] }, { $eq: ["$category", source.category] }] }, 3),
      oneIf({ $and: [{ $ne: [source.uploader ?? null, null] }, { $eq: ["$uploader", source.uploader] }] }, 2),
      { $multiply: [0.5, popularity] },
    ],
  }),
};

/**
 * One page of a feed. `before` freezes the set of videos at the first page, so uploads made while
 * someone scrolls do not shift later pages and repeat videos.
 */
export async function getFeed({ sort = "recent", filter = {}, page = 1, limit = 12, before, viewer, source }) {
  const now = before ? new Date(before) : new Date();
  const match = { ...filter, createdAt: { $lte: now } };
  if (source) match._id = { $ne: new mongoose.Types.ObjectId(source._id) };

  // Without a signed-in viewer there is nothing to personalise.
  const order = sort === "recommended" && !viewer ? "trending" : sort;
  const taste = order === "recommended" ? await tasteOf(viewer) : undefined;

  const [rows, total] = await Promise.all([
    Video.aggregate([
      { $match: match },
      { $addFields: { score: scores[order]({ now, taste, source }) } },
      { $sort: { score: -1, createdAt: -1, _id: -1 } },
      { $skip: (page - 1) * limit },
      { $limit: limit + 1 },
    ]),
    Video.countDocuments(match),
  ]);

  return {
    items: await presentVideos(rows.slice(0, limit)),
    page,
    hasMore: rows.length > limit,
    total,
    before: now.toISOString(),
  };
}
