// Subtitle tracks: anyone who can watch a video can read them, its owner manages them.
import Caption from "../models/Caption.js";
import Video from "../models/Video.js";
import { findViewable, isManager } from "../services/access.js";
import { ApiError, ok } from "../utils/http.js";

const MAX_TRACKS = 10;
const MAX_BYTES = 300 * 1024;

/** WebVTT text from an uploaded .vtt or .srt file, or null if it is neither. */
export function toWebVtt(raw) {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
  if (/^WEBVTT(\s|$)/.test(text)) return text;
  // SRT has numbered cues and commas in its times.
  if (/^\d+\n\d\d:\d\d:\d\d,\d{3} --> /.test(text)) {
    return `WEBVTT\n\n${text.replace(/(\d\d:\d\d:\d\d),(\d{3})/g, "$1.$2")}`;
  }
  return null;
}

export const listCaptions = async (req, res) => {
  const video = await findViewable(req.valid.params.id, req.user, "_id");
  return ok(res, await Caption.find({ videoid: video._id }).sort({ createdAt: 1 }).select("language label").lean());
};

export const getCaption = async (req, res) => {
  const video = await findViewable(req.valid.params.id, req.user, "_id");
  const track = await Caption.findOne({ _id: req.valid.params.captionId, videoid: video._id }).lean();
  if (!track) throw new ApiError(404, "Subtitles not found");
  return ok(res, { _id: track._id, language: track.language, label: track.label, vtt: track.content });
};

async function owned(req) {
  const video = await Video.findById(req.valid.params.id).select("userId uploader").lean();
  if (!video || !isManager(video, req.user)) throw new ApiError(404, "Video not found");
  return video;
}

export const addCaption = async (req, res) => {
  const video = await owned(req);
  if (!req.file) throw new ApiError(400, "Choose a .vtt or .srt file");
  if (req.file.size > MAX_BYTES) throw new ApiError(413, "The subtitle file is larger than 300 KB");
  if (req.file.buffer.includes(0)) throw new ApiError(415, "That is not a subtitle file");
  const content = toWebVtt(req.file.buffer.toString("utf8"));
  if (!content) throw new ApiError(415, "That is not a WebVTT or SRT subtitle file");
  if ((await Caption.countDocuments({ videoid: video._id })) >= MAX_TRACKS) {
    throw new ApiError(409, `A video can have at most ${MAX_TRACKS} subtitle tracks`);
  }
  const { language, label } = req.valid.body;
  const track = await Caption.create({ videoid: video._id, language, label: label || language, content });
  return ok(res, { _id: track._id, language: track.language, label: track.label }, 201);
};

export const removeCaption = async (req, res) => {
  const video = await owned(req);
  const removed = await Caption.findOneAndDelete({ _id: req.valid.params.captionId, videoid: video._id });
  if (!removed) throw new ApiError(404, "Subtitles not found");
  return ok(res, { removed: true });
};
