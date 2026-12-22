// Notifications: stored in the database, and pushed at once to the person's open pages.
import Notification from "../models/Notification.js";
import Subscription from "../models/Subscription.js";
import users from "../models/Auth.js";
import Video from "../models/Video.js";
import { emitToUser } from "../realtime/notify.js";
import { logger } from "../utils/logger.js";

/** Which preference switches off each kind of notification. */
export const PREFERENCE_OF = { subscriber: "subscribers", comment: "comments", reply: "replies", video: "videos", like: "likes" };
const WEEK = 7 * 24 * 60 * 60 * 1000;
const CHUNK = 500;

const POPULATE = [
  { path: "actor", select: "name channelname image" },
  { path: "video", select: "videotitle title" },
  { path: "comment", select: "text" },
];

/** A notification as the website shows it. */
export function present(notification) {
  const { actor, video, comment, user: _user, key: _key, ...rest } = notification;
  return {
    ...rest,
    actor: actor && { _id: actor._id, name: actor.channelname || actor.name, image: actor.image },
    video: video && { _id: video._id, title: video.videotitle || video.title || "Untitled video" },
    comment: comment && { _id: comment._id, text: String(comment.text ?? "").slice(0, 120) },
  };
}

async function deliver(rows) {
  if (!rows.length) return;
  const full = await Notification.find({ _id: { $in: rows.map((row) => row._id) } }).populate(POPULATE).lean();
  for (const notification of full) emitToUser(notification.user, "notification", present(notification));
}

const wants = (recipient, type) => recipient?.status !== "suspended" && recipient?.notificationPrefs?.[PREFERENCE_OF[type]] !== false;

/**
 * Tells one person about something. Nothing is created for your own activity, when the person has
 * switched this kind off, or (with a `key`) when the same thing was announced before.
 */
export async function notify({ user, type, actor, video, comment, key }) {
  if (!user || (actor && String(user) === String(actor))) return null;
  const recipient = await users.findById(user).select("status notificationPrefs").lean();
  if (!recipient || !wants(recipient, type)) return null;

  const fields = { user, type, actor, video, comment };
  let row;
  if (key) {
    const result = await Notification.findOneAndUpdate({ user, key }, { $setOnInsert: { ...fields, key } }, { upsert: true, returnDocument: "after", includeResultMetadata: true });
    if (result.lastErrorObject.updatedExisting) return null;
    row = result.value;
  } else {
    row = await Notification.create(fields);
  }
  await deliver([row]);
  return row;
}

/** Fire and forget: a failure to notify must never fail the action that caused it. */
export function notifyQuietly(details) {
  notify(details).catch((error) => logger.error("Could not create a notification", { type: details.type, error: error.message }));
}

/** Tells everyone who follows the channel that a video is out. */
async function announce(video) {
  const owner = video.userId ?? video.uploader;
  const followers = (await Subscription.find({ channel: owner }).select("subscriber").lean()).map((row) => row.subscriber);
  for (let i = 0; i < followers.length; i += CHUNK) {
    const recipients = await users.find({ _id: { $in: followers.slice(i, i + CHUNK) } }).select("status notificationPrefs").lean();
    const rows = await Notification.insertMany(
      recipients.filter((person) => wants(person, "video")).map((person) => ({ user: person._id, type: "video", actor: owner, video: video._id })),
      { ordered: false }
    );
    await deliver(rows);
  }
  return followers.length;
}

/**
 * Announces videos that have just become public (processed, published, or their scheduled time has
 * come). Each video is announced once. Older videos are never announced retroactively.
 */
export async function announceNewVideos(now = new Date()) {
  const due = await Video.find({
    notifiedAt: { $exists: false },
    "processing.state": "ready",
    visibility: "public",
    createdAt: { $gte: new Date(now - WEEK) },
    $or: [{ status: "published" }, { status: "scheduled", publishAt: { $lte: now } }],
  })
    .select("userId uploader")
    .limit(50)
    .lean();

  let announced = 0;
  for (const video of due) {
    // Claiming the video first means two servers (or two calls) cannot both announce it.
    const claimed = await Video.updateOne({ _id: video._id, notifiedAt: { $exists: false } }, { notifiedAt: now });
    if (claimed.modifiedCount) {
      await announce(video).catch((error) => logger.error("Could not announce a video", { error: error.message }));
      announced += 1;
    }
  }
  return announced;
}

export const announceQuietly = () =>
  announceNewVideos().catch((error) => logger.error("Could not announce new videos", { error: error.message }));

/** Removes notifications about comments that no longer exist. */
export const forgetComments = (ids) => Notification.deleteMany({ comment: { $in: ids } });

