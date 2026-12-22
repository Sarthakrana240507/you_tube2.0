// Creator Studio numbers. Every figure here is a sum or a count over records that exist in the
// database: daily watch records (models/VideoDaily.js), subscriptions, reactions and comments with
// the time they were made. Nothing is estimated or made up; where nothing was recorded the answer is 0.
import mongoose from "mongoose";
import Comment from "../models/Comment.js";
import CommentReport from "../models/CommentReport.js";
import Dislike from "../models/Dislike.js";
import Like from "../models/like.js";
import Subscription from "../models/Subscription.js";
import Video from "../models/Video.js";
import VideoDaily, { SOURCES } from "../models/VideoDaily.js";
import { ApiError } from "../utils/http.js";
import { presentVideos } from "./feed.js";
import { dayOf } from "./watch.js";

const DAY = 24 * 60 * 60 * 1000;
export const RANGES = [7, 28, 90, 365];

const ownedBy = (owner) => ({ $or: [{ userId: owner }, { uploader: String(owner) }] });
const dayKey = (date) => date.toISOString().slice(0, 10);
const byDay = { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "UTC" } };

/** Counts per day of records made in a window, as a map of "2026-12-01" to a number. */
async function perDay(Model, match) {
  const rows = await Model.aggregate([{ $match: match }, { $group: { _id: byDay, n: { $sum: 1 } } }]);
  return new Map(rows.map((row) => [row._id, row.n]));
}

const sum = (map, keys) => keys.reduce((total, key) => total + (map.get(key) ?? 0), 0);

export async function channelAnalytics(ownerId, { range = 28, videoId, now = new Date() } = {}) {
  const owner = new mongoose.Types.ObjectId(String(ownerId));
  const end = dayOf(now);
  const start = new Date(end - (range - 1) * DAY);
  const previousStart = new Date(start - range * DAY);
  const tomorrow = new Date(+end + DAY);

  const owned = await Video.find(ownedBy(owner)).select("_id").lean();
  const ids = owned.map((video) => video._id);
  if (videoId && !ids.some((id) => String(id) === String(videoId))) throw new ApiError(404, "Video not found");
  const scope = videoId ? [new mongoose.Types.ObjectId(String(videoId))] : ids;

  const days = Array.from({ length: range }, (_, i) => dayKey(new Date(+start + i * DAY)));
  const previousDays = Array.from({ length: range }, (_, i) => dayKey(new Date(+previousStart + i * DAY)));

  const watchMatch = { owner, videoid: { $in: scope }, day: { $gte: previousStart, $lt: tomorrow } };
  const window = { $gte: previousStart, $lt: tomorrow };
  const [watchRows, sourceRows, top, earliest, subscribers, likes, dislikes, comments] = await Promise.all([
    VideoDaily.aggregate([
      { $match: watchMatch },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$day" } }, views: { $sum: "$views" }, watchSeconds: { $sum: "$watchSeconds" } } },
    ]),
    VideoDaily.aggregate([
      { $match: { ...watchMatch, day: { $gte: start, $lt: tomorrow } } },
      { $group: { _id: null, ...Object.fromEntries(SOURCES.map((name) => [name, { $sum: `$sources.${name}` }])) } },
    ]),
    VideoDaily.aggregate([
      { $match: { ...watchMatch, day: { $gte: start, $lt: tomorrow } } },
      { $group: { _id: "$videoid", views: { $sum: "$views" }, watchSeconds: { $sum: "$watchSeconds" } } },
      { $match: { $or: [{ views: { $gt: 0 } }, { watchSeconds: { $gt: 0 } }] } },
      { $sort: { views: -1, watchSeconds: -1 } },
      { $limit: 5 },
    ]),
    VideoDaily.findOne({ owner }).sort({ day: 1 }).select("day").lean(),
    // Subscribers made in the window who still follow the channel.
    videoId ? new Map() : perDay(Subscription, { channel: owner, createdAt: window }),
    perDay(Like, { videoid: { $in: scope }, createdAt: window }),
    perDay(Dislike, { videoid: { $in: scope }, createdAt: window }),
    perDay(Comment, { videoId: { $in: scope }, userId: { $ne: owner }, createdAt: window }),
  ]);

  const watched = new Map(watchRows.map((row) => [row._id, row]));
  const series = days.map((date) => ({
    date,
    views: watched.get(date)?.views ?? 0,
    watchSeconds: Math.round(watched.get(date)?.watchSeconds ?? 0),
    newSubscribers: subscribers.get(date) ?? 0,
    likes: likes.get(date) ?? 0,
    comments: comments.get(date) ?? 0,
  }));

  const total = (key) => series.reduce((all, day) => all + day[key], 0);
  const views = total("views");
  const watchSeconds = total("watchSeconds");
  const prior = {
    views: previousDays.reduce((all, date) => all + (watched.get(date)?.views ?? 0), 0),
    watchSeconds: Math.round(previousDays.reduce((all, date) => all + (watched.get(date)?.watchSeconds ?? 0), 0)),
    newSubscribers: sum(subscribers, previousDays),
    likes: sum(likes, previousDays),
    comments: sum(comments, previousDays),
  };

  const topVideos = top.length
    ? (await presentVideos(await Video.find({ _id: { $in: top.map((row) => row._id) } }).lean(), undefined)).map((video) => {
        const row = top.find((entry) => String(entry._id) === String(video._id));
        return { ...video, periodViews: row.views, periodWatchSeconds: Math.round(row.watchSeconds) };
      })
    : [];
  topVideos.sort((a, b) => b.periodViews - a.periodViews || b.periodWatchSeconds - a.periodWatchSeconds);

  return {
    range,
    from: days[0],
    to: days.at(-1),
    days: series,
    totals: {
      views,
      watchSeconds,
      // Time watched divided by the views counted in the same days.
      averageViewDuration: views ? Math.round(watchSeconds / views) : 0,
      newSubscribers: total("newSubscribers"),
      likes: total("likes"),
      dislikes: sum(dislikes, days),
      comments: total("comments"),
      likesPer100Views: views ? Math.round((total("likes") / views) * 1000) / 10 : null,
    },
    previous: prior,
    sources: Object.fromEntries(SOURCES.map((name) => [name, sourceRows[0]?.[name] ?? 0])),
    topVideos,
    // The first day anything was recorded: earlier days are empty because nothing was kept, not because nothing happened.
    recordedSince: earliest ? dayKey(earliest.day) : null,
  };
}

/** The channel in total, as of now. */
export async function channelTotals(ownerId) {
  const owner = new mongoose.Types.ObjectId(String(ownerId));
  const [rows] = await Video.aggregate([
    { $match: ownedBy(owner) },
    {
      $group: {
        _id: null,
        all: { $sum: 1 },
        views: { $sum: "$views" },
        watchSeconds: { $sum: "$watchSeconds" },
        likes: { $sum: "$Like" },
        published: { $sum: { $cond: [{ $and: [{ $in: [{ $ifNull: ["$status", "published"] }, ["published"]] }, { $in: [{ $ifNull: ["$visibility", "public"] }, ["public"]] }] }, 1, 0] } },
        draft: { $sum: { $cond: [{ $eq: ["$status", "draft"] }, 1, 0] } },
        scheduled: { $sum: { $cond: [{ $eq: ["$status", "scheduled"] }, 1, 0] } },
        private: { $sum: { $cond: [{ $eq: ["$visibility", "private"] }, 1, 0] } },
        unlisted: { $sum: { $cond: [{ $eq: ["$visibility", "unlisted"] }, 1, 0] } },
      },
    },
  ]);
  const { _id, ...counts } = rows ?? { all: 0, views: 0, watchSeconds: 0, likes: 0, published: 0, draft: 0, scheduled: 0, private: 0, unlisted: 0 };
  return { ...counts, watchSeconds: Math.round(counts.watchSeconds) };
}

/** What people did on this channel lately: new subscribers, likes and comments, newest first. */
export async function recentActivity(ownerId, limit = 10) {
  const owner = new mongoose.Types.ObjectId(String(ownerId));
  const ids = (await Video.find(ownedBy(owner)).select("_id").lean()).map((video) => video._id);
  const [subscribers, likes, comments] = await Promise.all([
    Subscription.find({ channel: owner }).sort({ createdAt: -1 }).limit(limit).populate({ path: "subscriber", select: "name channelname image" }).lean(),
    Like.find({ videoid: { $in: ids } }).sort({ createdAt: -1 }).limit(limit).populate({ path: "viewer", select: "name channelname image" }).populate({ path: "videoid", select: "videotitle title" }).lean(),
    Comment.find({ videoId: { $in: ids }, userId: { $ne: owner } }).sort({ createdAt: -1 }).limit(limit).populate({ path: "userId", select: "name channelname image" }).populate({ path: "videoId", select: "videotitle title" }).lean(),
  ]);
  const who = (user) => (user ? { _id: user._id, name: user.channelname || user.name, image: user.image } : null);
  const title = (video) => (video ? { _id: video._id, title: video.videotitle || video.title } : null);
  return [
    ...subscribers.map((row) => ({ type: "subscriber", at: row.createdAt, actor: who(row.subscriber) })),
    ...likes.map((row) => ({ type: "like", at: row.createdAt, actor: who(row.viewer), video: title(row.videoid) })),
    ...comments.map((row) => ({ type: row.parentId ? "reply" : "comment", at: row.createdAt, actor: who(row.userId), video: title(row.videoId), text: row.text.slice(0, 160), commentId: row._id })),
  ]
    .sort((a, b) => b.at - a.at)
    .slice(0, limit);
}

/** Comments on this channel's videos, all or only those with open reports. */
export async function channelComments(ownerId, { filter = "all", q, page = 1, limit = 20 }) {
  const owner = new mongoose.Types.ObjectId(String(ownerId));
  const ids = (await Video.find(ownedBy(owner)).select("_id").lean()).map((video) => video._id);
  const match = { videoId: { $in: ids } };
  if (q) match.text = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  if (filter === "reported") {
    match._id = { $in: await CommentReport.find({ videoid: { $in: ids }, status: "open" }).distinct("commentid") };
  }

  const rows = await Comment.find(match)
    .sort({ createdAt: -1, _id: -1 })
    .skip((page - 1) * limit)
    .limit(limit + 1)
    .populate({ path: "userId", select: "name channelname image" })
    .populate({ path: "videoId", select: "videotitle title" })
    .lean();
  const shown = rows.slice(0, limit);
  const reports = await CommentReport.aggregate([
    { $match: { commentid: { $in: shown.map((row) => row._id) }, status: "open" } },
    { $group: { _id: "$commentid", count: { $sum: 1 }, reasons: { $addToSet: "$reason" } } },
  ]);
  const reported = new Map(reports.map((row) => [String(row._id), row]));
  return {
    items: shown.map(({ videoId, userId, ...comment }) => ({
      ...comment,
      userId,
      video: videoId ? { _id: videoId._id, title: videoId.videotitle || videoId.title } : null,
      reports: { count: reported.get(String(comment._id))?.count ?? 0, reasons: reported.get(String(comment._id))?.reasons ?? [] },
    })),
    page,
    hasMore: rows.length > limit,
  };
}
