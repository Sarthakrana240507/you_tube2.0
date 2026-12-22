// A channel owner's comment settings and the people they have hidden.
import ChannelBlock from "../models/ChannelBlock.js";
import users from "../models/Auth.js";
import { ApiError, ok } from "../utils/http.js";

const PERSON = "name channelname image";

export const getSettings = async (req, res) => {
  const rows = await ChannelBlock.find({ channel: req.user._id }).sort({ createdAt: -1 }).populate({ path: "blocked", select: PERSON }).lean();
  return ok(res, {
    commentsOnByDefault: req.user.commentsOnByDefault !== false,
    blocked: rows.filter((row) => row.blocked).map((row) => ({ _id: row.blocked._id, name: row.blocked.channelname || row.blocked.name, image: row.blocked.image })),
  });
};

export const updateSettings = async (req, res) => {
  await users.updateOne({ _id: req.user._id }, { $set: req.valid.body });
  return ok(res, { commentsOnByDefault: req.valid.body.commentsOnByDefault });
};

export const hideUser = async (req, res) => {
  const { userId } = req.valid.params;
  if (String(req.user._id) === userId) throw new ApiError(400, "You cannot hide yourself");
  if (!(await users.exists({ _id: userId }))) throw new ApiError(404, "User not found");
  await ChannelBlock.updateOne({ channel: req.user._id, blocked: userId }, { $setOnInsert: { channel: req.user._id, blocked: userId } }, { upsert: true });
  return ok(res, { hidden: true });
};

export const unhideUser = async (req, res) => {
  await ChannelBlock.deleteOne({ channel: req.user._id, blocked: req.valid.params.userId });
  return ok(res, { hidden: false });
};
