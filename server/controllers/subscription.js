// Following channels. The channel's `subscriberCount` is kept in step with the subscriptions.
import mongoose from "mongoose";
import Subscription from "../models/Subscription.js";
import users from "../models/Auth.js";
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
