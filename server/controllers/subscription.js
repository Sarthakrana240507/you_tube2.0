// Following channels. The channel's `subscriberCount` is kept in step with the subscriptions.
import mongoose from "mongoose";
import Subscription from "../models/Subscription.js";
import users from "../models/Auth.js";
import { getFeed } from "../services/feed.js";
import { notifyQuietly } from "../services/notifications.js";
import { ApiError, ok } from "../utils/http.js";

async function channelOf(id) {
  const channel = await users.findOne({ _id: id, status: "active", channelname: { $exists: true, $ne: "" } }).select("_id").lean();
  if (!channel) throw new ApiError(404, "Channel not found");
  return channel;
}

const countOf = async (id) => (await users.findById(id).select("subscriberCount").lean()).subscriberCount;

export const getSubscription = async (req, res) => {
  const { channelId } = req.valid.params;
  await channelOf(channelId);
  const subscribed = Boolean(req.user && (await Subscription.exists({ subscriber: req.user._id, channel: channelId })));
  return ok(res, { subscribed, subscribers: await countOf(channelId) });
};

export const subscribe = async (req, res) => {
  const { channelId } = req.valid.params;
  await channelOf(channelId);
  if (String(req.user._id) === channelId) throw new ApiError(400, "You cannot subscribe to your own channel");
  try {
    await Subscription.create({ subscriber: req.user._id, channel: new mongoose.Types.ObjectId(channelId) });
    await users.updateOne({ _id: channelId }, { $inc: { subscriberCount: 1 } });
    notifyQuietly({ user: channelId, type: "subscriber", actor: req.user._id, key: `sub:${req.user._id}` });
  } catch (error) {
    if (error.code !== 11000) throw error; // already subscribed
  }
  return ok(res, { subscribed: true, subscribers: await countOf(channelId) });
};

export const unsubscribe = async (req, res) => {
  const { channelId } = req.valid.params;
  const removed = await Subscription.findOneAndDelete({ subscriber: req.user._id, channel: channelId });
  if (removed) await users.updateOne({ _id: channelId, subscriberCount: { $gt: 0 } }, { $inc: { subscriberCount: -1 } });
  return ok(res, { subscribed: false, subscribers: (await users.findById(channelId).select("subscriberCount").lean())?.subscriberCount ?? 0 });
};

/** The channels this person follows, newest subscription first. */
export const listSubscriptions = async (req, res) => {
  const rows = await Subscription.find({ subscriber: req.user._id })
    .sort({ createdAt: -1 })
    .populate({ path: "channel", select: "name channelname image verified subscriberCount" })
    .lean();
  return ok(
    res,
    rows
      .filter((row) => row.channel)
      .map(({ channel, createdAt }) => ({
        _id: channel._id,
        name: channel.channelname || channel.name,
        image: channel.image,
        verified: Boolean(channel.verified),
        subscribers: channel.subscriberCount ?? 0,
        since: createdAt,
      }))
  );
};

/** New videos from the channels this person follows. */
export const subscriptionFeed = async (req, res) => {
  const channels = (await Subscription.find({ subscriber: req.user._id }).select("channel").lean()).map((row) => String(row.channel));
  const { page, limit, before } = req.valid.query;
  return ok(res, await getFeed({ sort: "recent", filter: { uploader: { $in: channels } }, page, limit, before, viewer: req.user }));
};
