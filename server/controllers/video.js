import Caption from "../models/Caption.js";
import History from "../models/history.js";
import Video from "../models/Video.js";
import { getFeed, presentVideos } from "../services/feed.js";
import { ApiError, ok } from "../utils/http.js";
import { findViewable } from "../services/access.js";
import { resumePoint, trackWatch, viewerKey } from "../services/watch.js";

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
  shown.captions = await Caption.find({ videoid: video._id }).sort({ createdAt: 1 }).select("language label").lean();
  if (req.user) {
    const entry = await History.findOne({ viewer: req.user._id, videoid: video._id }).select("position").lean();
    shown.resume = resumePoint(entry, video.duration);
  }
  return ok(res, shown);
};

export const listRelated = async (req, res) => {
  const source = await findViewable(req.valid.params.id, req.user, "category uploader tags videotitle title");
  const { page, limit, before } = req.valid.query;
  return ok(res, await getFeed({ sort: "related", source, page, limit, before, viewer: req.user }));
};

/** The browser's report of what it played. See services/watch.js for how it is checked. */
export const watch = async (req, res) => {
  const video = await findViewable(req.valid.params.id, req.user, "duration");
  const { position, watched, source } = req.valid.body;
  return ok(res, await trackWatch({ video, user: req.user, key: viewerKey(req), position, watched, source }));
};

export const addExternalVideo = async (req, res) => {
  const { title, videoUrl } = req.valid.body;
  const video = await Video.create({ title, videotitle: title, videoUrl, userId: req.user._id, publishedAt: new Date() });
  return ok(res, video, 201);
};

/** Runs before an upload is accepted, so people without a channel cannot store files. */
export const requireChannel = (req, res, next) =>
  next(req.user.channelname ? undefined : new ApiError(403, "Create a channel before uploading"));
