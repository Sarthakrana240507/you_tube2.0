// "For you": a transparent, rule-based recommendation. Every signal is listed here with its weight,
// and every recommended video can say which signals picked it. There is no hidden model: to change
// what is recommended, change a weight below, or add a signal to `signalsOf` and `scoreOf` together.
//
// What it learns from, all of it the person's own activity:
//   watch history (how much of each video they really watched), likes, and the channels they subscribe to.
//   What it compares with: category, tags, channel, popularity and age of each video.
import History from "../models/history.js";
import Like from "../models/like.js";
import Subscription from "../models/Subscription.js";
import Video from "../models/Video.js";

export const WEIGHTS = {
  category: 3, // the person's favourite category (scaled for the 2nd and 3rd favourites)
  tag: 0.8, // for each of their favourite tags the video has (at most 3 count)
  subscribed: 2.5, // from a channel they subscribe to
  watchedChannel: 1.2, // from a channel they watch a lot
  popularity: 1, // log of the view count
  freshness: 2, // fades over a few weeks
  finished: -10, // already watched to the end
  started: -2, // started, not finished
};

const LIMITS = { history: 100, likes: 100, categories: 3, tags: 8, channels: 5 };
const LIKE_STRENGTH = 2;
const FINISHED = 0.8;

const lower = (list) => (list ?? []).map((item) => String(item).toLowerCase());
const top = (counts, n) => [...counts].sort((a, b) => b[1] - a[1]).slice(0, n);
const bump = (counts, key, by) => key && counts.set(key, (counts.get(key) ?? 0) + by);

/**
 * How much of a video a viewer really watched, from 0 to 1. Records from before watch time was kept
 * say nothing, so they count for half. A few seconds is an accident, not interest.
 */
export function engagement(entry, duration) {
  const watched = entry.watchSeconds ?? 0;
  if (!watched && !entry.position) return 0.5;
  if (watched < 5) return 0;
  return duration ? Math.min(1, watched / duration) : 1;
}

/** What this viewer's activity says they like. */
export async function buildTaste(viewerId) {
  const viewer = viewerId._id ?? viewerId;
  const [history, likes, subscriptions] = await Promise.all([
    History.find({ viewer }).sort({ watchedAt: -1 }).limit(LIMITS.history).select("videoid watchSeconds position").lean(),
    Like.find({ viewer }).sort({ createdAt: -1 }).limit(LIMITS.likes).select("videoid").lean(),
    Subscription.find({ subscriber: viewer }).select("channel").lean(),
  ]);
  const videos = await Video.find({ _id: { $in: [...history, ...likes].map((row) => row.videoid) } })
    .select("category tags uploader duration")
    .lean();
  const byId = new Map(videos.map((video) => [String(video._id), video]));

  const categories = new Map();
  const tags = new Map();
  const channels = new Map();
  const finished = new Set();
  const started = new Set();
  const learn = (video, strength) => {
    if (!strength) return;
    if (video.category && video.category !== "other") bump(categories, video.category, strength);
    for (const tag of lower(video.tags)) bump(tags, tag, strength);
    bump(channels, video.uploader, strength);
  };

  for (const entry of history) {
    const video = byId.get(String(entry.videoid));
    if (!video) continue;
    const share = engagement(entry, video.duration);
    learn(video, share);
    (share >= FINISHED ? finished : started).add(String(video._id));
  }
  for (const like of likes) {
    const video = byId.get(String(like.videoid));
    if (video) learn(video, LIKE_STRENGTH);
  }

  const favouriteCategories = top(categories, LIMITS.categories);
  const strongest = favouriteCategories[0]?.[1] ?? 1;
  return {
    // [name, weight from 0 to 1], best first.
    categoryWeights: favouriteCategories.map(([name, strength]) => [name, strength / strongest]),
    categories: favouriteCategories.map(([name]) => name),
    tags: top(tags, LIMITS.tags).map(([name]) => name),
    channels: top(channels, LIMITS.channels).map(([name]) => name),
    subscribed: subscriptions.map((row) => String(row.channel)),
    finished: [...finished].map(String),
    started: [...started].map(String),
    // Kept under the name earlier code used: everything this person has opened.
    watched: history.map((row) => row.videoid),
  };
}

const oneIf = (condition, points) => ({ $cond: [condition, points, 0] });

/** The score of a video as a database expression: each rule adds its weight. */
export function recommendedScore({ taste, now, hoursOld, popularity }) {
  return {
    $add: [
      ...taste.categoryWeights.map(([name, share]) => oneIf({ $eq: ["$category", name] }, WEIGHTS.category * share)),
      {
        $multiply: [
          WEIGHTS.tag,
          { $min: [3, { $size: { $setIntersection: [{ $map: { input: { $ifNull: ["$tags", []] }, as: "tag", in: { $toLower: "$$tag" } } }, taste.tags] } }] },
        ],
      },
      oneIf({ $in: ["$uploader", taste.subscribed] }, WEIGHTS.subscribed),
      oneIf({ $in: ["$uploader", taste.channels] }, WEIGHTS.watchedChannel),
      { $multiply: [WEIGHTS.popularity, popularity] },
      { $multiply: [WEIGHTS.freshness, { $divide: [1, { $add: [1, { $divide: [hoursOld(now), 24 * 7] }] }] }] },
      oneIf({ $in: [{ $toString: "$_id" }, taste.finished] }, WEIGHTS.finished),
      oneIf({ $in: [{ $toString: "$_id" }, taste.started] }, WEIGHTS.started),
    ],
  };
}

const sentenceCase = (word) => `${word[0].toUpperCase()}${word.slice(1)}`;

/** In words, why a video was picked for this person. Empty when nothing personal applied. */
export function explain(video, taste) {
  const reasons = [];
  if (taste.subscribed.includes(String(video.uploader))) reasons.push("From a channel you subscribe to");
  else if (taste.channels.includes(String(video.uploader))) reasons.push("From a channel you watch often");
  const sharedTags = lower(video.tags).filter((tag) => taste.tags.includes(tag)).slice(0, 2);
  if (sharedTags.length) reasons.push(`Matches your interest in ${sharedTags.join(" and ")}`);
  if (video.category && taste.categories.includes(video.category)) reasons.push(`Because you watch ${sentenceCase(video.category)} videos`);
  return reasons.slice(0, 2);
}

