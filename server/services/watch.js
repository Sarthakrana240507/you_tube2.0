// Watch tracking: views, watch time and the place where someone stopped.
//
// The browser reports what it played every few seconds. The server does not simply believe it: time
// is credited only as fast as it really passes, a view needs a real stretch of watching, and one
// viewer adds at most one view a day. Reloading the page or replaying cannot raise the count.
import { createHash } from "node:crypto";
import History from "../models/history.js";
import Video from "../models/Video.js";
import ViewLog from "../models/ViewLog.js";
import VideoDaily from "../models/VideoDaily.js";

const MAX_CREDIT = 30; // seconds per report

/** Who is watching, as far as repeat views are concerned. */
export function viewerKey(req) {
  if (req.user) return `u:${req.user._id}`;
  const text = `${req.ip}|${req.get("user-agent") ?? ""}`;
  return `a:${createHash("sha256").update(text).digest("hex").slice(0, 32)}`;
}

/** Seconds of watching needed before a view counts: half of a short video, 30 s of a long one. */
export const viewThreshold = (duration) => Math.max(1, Math.min(30, (duration || 60) / 2));

/** The start of the day (UTC) that statistics are grouped by. */
export const dayOf = (date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

export async function trackWatch({ video, user, key, position, watched, source, now = new Date() }) {
  const { value: log, lastErrorObject } = await ViewLog.findOneAndUpdate(
    { videoid: video._id, viewer: key },
    { $setOnInsert: { lastPingAt: now, watched: 0, counted: false } },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true, includeResultMetadata: true }
  );

  // Credit only what real time allows: the time since the viewer's previous report, so the total
  // can never be more than the time that has really passed. A first report only starts the clock.
  // The update names the time it was based on, so reports sent at once cannot all be credited.
  const elapsed = lastErrorObject.updatedExisting ? Math.max(0, (now - log.lastPingAt) / 1000) : 0;
  const wanted = Math.min(watched, elapsed, MAX_CREDIT);
  const updated = await ViewLog.findOneAndUpdate(
    { _id: log._id, lastPingAt: log.lastPingAt },
    { $set: { lastPingAt: now }, $inc: { watched: wanted } },
    { returnDocument: "after" }
  );
  const credit = updated ? wanted : 0;
  const total = updated?.watched ?? log.watched;

  let counted = false;
  if (total >= viewThreshold(video.duration)) {
    const first = await ViewLog.updateOne({ _id: log._id, counted: false }, { counted: true });
    if (first.modifiedCount) {
      await Video.updateOne({ _id: video._id }, { $inc: { views: 1 } });
      counted = true;
    }
  }
  if (credit > 0) await Video.updateOne({ _id: video._id }, { $inc: { watchSeconds: credit } });

  // The same facts, by day, for the creator's analytics. Only what the checks above allowed.
  const owner = video.userId ?? video.uploader;
  if (owner && (counted || credit > 0)) {
    const increments = { views: counted ? 1 : 0, watchSeconds: credit };
    if (counted) increments[`sources.${source ?? "direct"}`] = 1;
    await VideoDaily.updateOne(
      { videoid: video._id, day: dayOf(now) },
      { $setOnInsert: { owner }, $inc: increments },
      { upsert: true }
    );
  }

  // Nothing is added to the history while the viewer has paused it.
  if (user && !user.historyPaused) {
    const place = video.duration ? Math.min(position, video.duration) : position;
    await History.findOneAndUpdate(
      { viewer: user._id, videoid: video._id },
      { $set: { position: place, watchedAt: now }, $inc: { watchSeconds: credit } },
      { upsert: true }
    );
  }

  const { views } = await Video.findById(video._id).select("views").lean();
  return { counted, views };
}

/** Where to resume: not at the very start, and not when the video was nearly finished. */
export function resumePoint(entry, duration) {
  const position = entry?.position ?? 0;
  if (position < 5) return 0;
  if (duration && position > Math.max(duration - 10, duration * 0.95)) return 0;
  return Math.floor(position);
}
