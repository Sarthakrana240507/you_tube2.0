import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import users from "../models/Auth.js";
import Video from "../models/Video.js";
import { getConfig } from "../config/env.js";
import { cloudEnabled, forgetProfileImage, storeProfileImage } from "../services/cloudinary.js";
import { channelFacts } from "../services/channel.js";
import { PUBLIC_FIELDS, toAccount } from "../services/users.js";
import { ApiError, ok } from "../utils/http.js";
import { imageExtension } from "../utils/images.js";
import { logger } from "../utils/logger.js";

export const getMe = (req, res) => ok(res, toAccount(req.user));

export const getPublicProfile = async (req, res) => {
  const user = await users.findOne({ _id: req.valid.params.id, status: "active" }).select(PUBLIC_FIELDS).lean();
  if (!user) throw new ApiError(404, "Channel not found");
  return ok(res, { ...user, ...(await channelFacts(user, req.user)) });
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

/** Where a picture goes: Cloudinary when it is set up (it survives redeploys), this server's disk otherwise. */
async function saveImage(req, field, folder) {
  const extension = req.file && imageExtension(req.file.buffer);
  if (!extension) throw new ApiError(415, "Please upload a JPEG, PNG or WebP image");

  let address;
  if (cloudEnabled()) {
    try {
      address = await storeProfileImage(req.user._id, field, req.file.buffer);
    } catch (error) {
      logger.error("Could not store a profile image", { error: error.message });
      throw new ApiError(503, "Image storage is not available right now");
    }
  } else {
    const directory = path.join(getConfig().uploadDir, folder);
    await fs.mkdir(directory, { recursive: true });
    const file = `${randomUUID()}${extension}`;
    await fs.writeFile(path.join(directory, file), req.file.buffer);
    address = `/uploads/${folder}/${file}`;
  }

  const previous = req.user[field];
  req.user[field] = address;
  await req.user.save();
  await dropImage(previous, folder);
  return toAccount(req.user);
}

async function dropImage(address, folder) {
  if (address?.startsWith(`/uploads/${folder}/`)) {
    await fs.rm(path.join(getConfig().uploadDir, folder, path.basename(address)), { force: true });
  } else {
    await forgetProfileImage(address);
  }
}

export const uploadAvatar = async (req, res) => ok(res, await saveImage(req, "image", "avatars"));
export const uploadBanner = async (req, res) => ok(res, await saveImage(req, "banner", "banners"));

export const removeBanner = async (req, res) => {
  const previous = req.user.banner;
  req.user.banner = undefined;
  await req.user.save();
  await dropImage(previous, "banners");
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
