import mongoose from "mongoose";
import History from "../models/history.js";
import Like from "../models/like.js";
import Video from "../models/Video.js";
import { canView, isManager, listedFilter } from "./access.js";
import { mediaUrls } from "./media.js";

const CHANNEL_FIELDS = "channelname name image verified subscriberCount";
const HOUR = 60 * 60 * 1000;

/**
 * Turns stored records into what the website shows. Never includes private account fields,
 * storage details, or (for other people) the processing state.
 */
export async function presentVideos(videos, viewer) {
  await Video.populate(videos, { path: "userId", select: CHANNEL_FIELDS });
  return videos.map((record) => {
    const { userId, score: _score, released: _released, media, processing, ...video } = record;
    // Older records were saved with stray quotes around the URL.
    if (video.videoUrl) video.videoUrl = video.videoUrl.replace(/"/g, "").trim();
    if (userId?._id) {
      video.channel = {
        _id: userId._id,
        name: userId.channelname || userId.name,
        image: userId.image,
        verified: Boolean(userId.verified),
        subscribers: userId.subscriberCount ?? 0,
      };
    }
    const ready = !processing?.state || processing.state === "ready";
    const urls = mediaUrls(record);
    if (urls) {
      video.thumbnail = urls.thumbnail;
      if (ready) video.playback = { hls: urls.hls, download: urls.download };
    }
    if (isManager(record, viewer)) {
      video.processing = processing?.state ? processing : { state: "ready" };
      video.qualities = media?.renditions?.map((r) => r.quality) ?? [];
      video.customThumbnail = Boolean(media?.customThumbnail);
    } else {
      delete video.publishAt;
      delete video.watchSeconds;
    }
    return video;
  });
}

/** Library entries ({ videoid: video }) this person may still see, with channel details. */
export async function presentEntries(rows, viewer) {
  const visible = rows.filter((row) => row.videoid && canView(row.videoid, viewer));
  const shown = await presentVideos(visible.map((row) => row.videoid), viewer);
  return visible.map((row, i) => ({ ...row, videoid: shown[i] }));
}

const oneIf = (condition, points) => ({ $cond: [condition, points, 0] });
const views = { $ifNull: ["$views", 0] };
const popularity = { $log10: { $add: [views, 1] } };
const hoursOld = (now) => ({ $max: [0, { $divide: [{ $subtract: [now, "$released"] }, HOUR] }] });

/** What someone has watched and liked, used to rank their recommendations. */
async function tasteOf(viewerId) {
  const viewer = viewerId._id ?? viewerId;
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

const STOP_WORDS = new Set("a an and are as at be by for from how in is it of on or the to this that with what why you your my our i we about into".split(" "));
const words = (text) =>
  [...new Set(String(text ?? "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2 && !STOP_WORDS.has(word)))].slice(0, 20);
const lowered = (list) => (list ?? []).map((item) => String(item).toLowerCase());
const keywordsOf = (source) => words(source.videotitle || source.title);
/** The words of a title, as the database can compare them with the source's. */
const titleWords = (...fields) => ({
  $split: [{ $toLower: { $ifNull: [fields[0], fields[1], ""] } }, " "],
});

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
  // Same topic first (tags, title words, category), then the same channel, then what this viewer
  // tends to watch. Videos they have already watched go down.
  related: ({ source, taste }) => ({
    $add: [
      oneIf({ $and: [{ $ne: [source.category ?? "other", "other"] }, { $eq: ["$category", source.category] }] }, 3),
      oneIf({ $and: [{ $ne: [source.uploader ?? null, null] }, { $eq: ["$uploader", source.uploader] }] }, 2),
      { $multiply: [2.5, { $size: { $setIntersection: [{ $map: { input: { $ifNull: ["$tags", []] }, as: "tag", in: { $toLower: "$$tag" } } }, lowered(source.tags)] } }] },
      { $multiply: [1, { $size: { $setIntersection: [titleWords("$videotitle", "$title"), keywordsOf(source)] } }] },
      ...(taste
        ? [
            oneIf({ $in: ["$category", taste.categories] }, 1),
            oneIf({ $in: ["$uploader", taste.channels] }, 0.5),
            oneIf({ $in: ["$_id", taste.watched] }, -3),
          ]
        : []),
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
  const match = {
    $and: [
      filter,
      listedFilter({ viewer, now }),
      // Old records have no publication time; their upload time stands in.
      { $or: [{ publishedAt: { $lte: now } }, { publishedAt: null, createdAt: { $lte: now } }] },
      ...(source ? [{ _id: { $ne: new mongoose.Types.ObjectId(source._id) } }] : []),
    ],
  };

  // Without a signed-in viewer there is nothing to personalise.
  const order = sort === "recommended" && !viewer ? "trending" : sort;
  const taste = (order === "recommended" || order === "related") && viewer ? await tasteOf(viewer) : undefined;

  const [rows, total] = await Promise.all([
    Video.aggregate([
      { $match: match },
      { $addFields: { released: { $ifNull: ["$publishedAt", "$createdAt"] } } },
      { $addFields: { score: scores[order]({ now, taste, source }) } },
      { $sort: { score: -1, released: -1, _id: -1 } },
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
