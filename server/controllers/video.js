import fs from "node:fs/promises";
import Video from "../models/Video.js";
import { getFeed, presentVideos } from "../services/feed.js";
import { ApiError, ok } from "../utils/http.js";

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const listVideos = async (req, res) => {
  const { q, uploader, category, sort, page, limit, before } = req.valid.query;
  const filter = {};
  if (uploader) filter.uploader = uploader;
  if (category) filter.category = category;
  if (q) {
    const pattern = new RegExp(escapeRegex(q), "i");
    filter.$or = ["videotitle", "title", "videochanel", "description"].map((field) => ({ [field]: pattern }));
  }
  return ok(res, await getFeed({ sort, filter, page, limit, before, viewer: req.user?._id }));
};

export const getVideo = async (req, res) => {
  const video = await Video.findById(req.valid.params.id).lean();
  if (!video) throw new ApiError(404, "Video not found");
  const [shown] = await presentVideos([video]);
  return ok(res, shown);
};

export const listRelated = async (req, res) => {
  const source = await Video.findById(req.valid.params.id).select("category uploader").lean();
  if (!source) throw new ApiError(404, "Video not found");
  const { page, limit, before } = req.valid.query;
  return ok(res, await getFeed({ sort: "related", source, page, limit, before }));
};

export const addView = async (req, res) => {
  const video = await Video.findByIdAndUpdate(
    req.valid.params.id,
    { $inc: { views: 1 } },
    { returnDocument: "after" }
  ).lean();
  if (!video) throw new ApiError(404, "Video not found");
  return ok(res, { views: video.views });
};

export const addExternalVideo = async (req, res) => {
  const { title, videoUrl } = req.valid.body;
  const video = await Video.create({ title, videotitle: title, videoUrl, userId: req.user._id });
  return ok(res, video, 201);
};

/** Runs before the file is accepted, so people without a channel cannot store files. */
export const requireChannel = (req, res, next) =>
  next(req.user.channelname ? undefined : new ApiError(403, "Create a channel before uploading"));

export const uploadVideo = async (req, res) => {
  const { videotitle, description, category, duration } = req.valid.body;

  const video = await Video.create({
    videotitle,
    description,
    category,
    duration,
    videochanel: req.user.channelname,
    uploader: String(req.user._id),
    userId: req.user._id,
    filename: req.file.originalname,
    filepath: `uploads/${req.file.filename}`,
    filetype: req.file.mimetype,
    filesize: String(req.file.size),
  });
  return ok(res, video, 201);
};

/** Error middleware for the upload route: a rejected request must not leave a file behind. */
export const discardUpload = async (error, req, res, next) => {
  if (req.file) await fs.rm(req.file.path, { force: true });
  next(error);
};
