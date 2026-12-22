import Notification from "../models/Notification.js";
import users from "../models/Auth.js";
import { present } from "../services/notifications.js";
import { ApiError, ok } from "../utils/http.js";

const POPULATE = [
  { path: "actor", select: "name channelname image" },
  { path: "video", select: "videotitle title" },
  { path: "comment", select: "text" },
];

export const listNotifications = async (req, res) => {
  const { page, limit, unread } = req.valid.query;
  const mine = { user: req.user._id };
  const [rows, unreadCount] = await Promise.all([
    Notification.find({ ...mine, ...(unread ? { read: false } : {}) })
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit + 1)
      .populate(POPULATE)
      .lean(),
    Notification.countDocuments({ ...mine, read: false }),
  ]);
  return ok(res, { items: rows.slice(0, limit).map(present), unread: unreadCount, page, hasMore: rows.length > limit });
};

export const unreadCount = async (req, res) =>
  ok(res, { unread: await Notification.countDocuments({ user: req.user._id, read: false }) });

export const markRead = async (req, res) => {
  const done = await Notification.updateOne({ _id: req.valid.params.id, user: req.user._id }, { read: true });
  if (!done.matchedCount) throw new ApiError(404, "Notification not found");
  return ok(res, { read: true });
};

export const markAllRead = async (req, res) => {
  const done = await Notification.updateMany({ user: req.user._id, read: false }, { read: true });
  return ok(res, { updated: done.modifiedCount });
};

export const removeNotification = async (req, res) => {
  const done = await Notification.deleteOne({ _id: req.valid.params.id, user: req.user._id });
  if (!done.deletedCount) throw new ApiError(404, "Notification not found");
  return ok(res, { removed: true });
};

export const removeAll = async (req, res) => {
  const done = await Notification.deleteMany({ user: req.user._id });
  return ok(res, { removed: done.deletedCount });
};

const prefsOf = (user) => {
  const { subscribers = true, comments = true, replies = true, videos = true, likes = true } = user.notificationPrefs ?? {};
  return { subscribers, comments, replies, videos, likes };
};

export const getPreferences = async (req, res) => ok(res, prefsOf(req.user));

export const updatePreferences = async (req, res) => {
  const changes = Object.fromEntries(Object.entries(req.valid.body).map(([key, value]) => [`notificationPrefs.${key}`, value]));
  const updated = await users.findByIdAndUpdate(req.user._id, { $set: changes }, { returnDocument: "after" }).select("notificationPrefs").lean();
  return ok(res, prefsOf(updated));
};
