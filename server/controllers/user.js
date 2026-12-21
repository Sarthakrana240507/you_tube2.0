import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import users from "../models/Auth.js";
import Video from "../models/Video.js";
import { getConfig } from "../config/env.js";
import { PUBLIC_FIELDS, toAccount } from "../services/users.js";
import { ApiError, ok } from "../utils/http.js";
import { imageExtension } from "../utils/images.js";

export const getMe = (req, res) => ok(res, toAccount(req.user));

export const getPublicProfile = async (req, res) => {
  const user = await users.findOne({ _id: req.valid.params.id, status: "active" }).select(PUBLIC_FIELDS).lean();
  if (!user) throw new ApiError(404, "Channel not found");
  return ok(res, user);
};

export const updateMe = async (req, res) => {
  const { socialLinks, ...changes } = req.valid.body;
  if (changes.username && (await users.exists({ username: changes.username, _id: { $ne: req.user._id } }))) {
    throw new ApiError(409, "That username is taken");
  }
  req.user.set(changes);
  for (const [key, value] of Object.entries(socialLinks ?? {})) req.user.set(`socialLinks.${key}`, value);
  await req.user.save();
  // Videos keep a copy of the channel name for display.
  if (changes.channelname) await Video.updateMany({ uploader: String(req.user._id) }, { videochanel: changes.channelname });
  return ok(res, toAccount(req.user));
};

export const uploadAvatar = async (req, res) => {
  const extension = req.file && imageExtension(req.file.buffer);
  if (!extension) throw new ApiError(415, "Please upload a JPEG, PNG or WebP image");

  const folder = path.join(getConfig().uploadDir, "avatars");
  await fs.mkdir(folder, { recursive: true });
  const file = `${randomUUID()}${extension}`;
  await fs.writeFile(path.join(folder, file), req.file.buffer);

  const previous = req.user.image;
  req.user.image = `/uploads/avatars/${file}`;
  await req.user.save();
  if (previous?.startsWith("/uploads/avatars/")) {
    await fs.rm(path.join(folder, path.basename(previous)), { force: true });
  }
  return ok(res, toAccount(req.user));
};

export const setRole = async (req, res) => {
  if (String(req.user._id) === req.valid.params.id) throw new ApiError(400, "You cannot change your own role");
  const user = await users.findByIdAndUpdate(req.valid.params.id, { role: req.valid.body.role }, { returnDocument: "after" });
  if (!user) throw new ApiError(404, "User not found");
  return ok(res, { _id: user._id, role: user.role });
};

export const setVerified = async (req, res) => {
  const user = await users.findByIdAndUpdate(req.valid.params.id, { verified: req.valid.body.verified }, { returnDocument: "after" });
  if (!user) throw new ApiError(404, "User not found");
  return ok(res, { _id: user._id, verified: user.verified });
};
