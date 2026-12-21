import Video from "../models/Video.js";
import { getFeed, presentVideos } from "../services/feed.js";
import { ApiError, ok } from "../utils/http.js";
import { findViewable } from "../services/access.js";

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
  return ok(res, await getFeed({ sort, filter, page, limit, before, viewer: req.user }));
};

export const getVideo = async (req, res) => {
  const video = await findViewable(req.valid.params.id, req.user);
  const [shown] = await presentVideos([video], req.user);
  return ok(res, shown);
};

export const listRelated = async (req, res) => {
  const source = await findViewable(req.valid.params.id, req.user, "category uploader");
  const { page, limit, before } = req.valid.query;
  return ok(res, await getFeed({ sort: "related", source, page, limit, before, viewer: req.user }));
};

export const addView = async (req, res) => {
  await findViewable(req.valid.params.id, req.user, "_id");
  const video = await Video.findByIdAndUpdate(
    req.valid.params.id,
    { $inc: { views: 1 } },
    { returnDocument: "after" }
  ).lean();
  return ok(res, { views: video.views });
};

export const addExternalVideo = async (req, res) => {
  const { title, videoUrl } = req.valid.body;
  const video = await Video.create({ title, videotitle: title, videoUrl, userId: req.user._id, publishedAt: new Date() });
  return ok(res, video, 201);
};

/** Runs before an upload is accepted, so people without a channel cannot store files. */
export const requireChannel = (req, res, next) =>
  next(req.user.channelname ? undefined : new ApiError(403, "Create a channel before uploading"));
