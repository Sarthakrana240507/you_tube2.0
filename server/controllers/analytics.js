// Creator Studio: numbers, recent activity and comment moderation for the signed-in creator's channel.
import Comment from "../models/Comment.js";
import CommentReport from "../models/CommentReport.js";
import Video from "../models/Video.js";
import { isManager } from "../services/access.js";
import { channelAnalytics, channelComments, channelTotals, recentActivity } from "../services/analytics.js";
import { ApiError, ok } from "../utils/http.js";

export const analytics = async (req, res) => {
  const { range, videoId } = req.valid.query;
  const report = await channelAnalytics(req.user._id, { range, videoId });
  // Whole-channel figures belong with the channel, not with one video.
  const channel = videoId ? undefined : { ...(await channelTotals(req.user._id)), subscribers: req.user.subscriberCount ?? 0 };
  return ok(res, { ...report, channel });
};

export const activity = async (req, res) => ok(res, await recentActivity(req.user._id, req.valid.query.limit));

export const comments = async (req, res) => ok(res, await channelComments(req.user._id, req.valid.query));

/** Keeps a comment and closes the reports about it. (Removing it closes them too.) */
export const dismissReports = async (req, res) => {
  const comment = await Comment.findById(req.valid.params.id).select("videoId").lean();
  const video = comment && (await Video.findById(comment.videoId).select("userId uploader").lean());
  if (!video || !isManager(video, req.user)) throw new ApiError(404, "Comment not found");
  const done = await CommentReport.updateMany({ commentid: comment._id, status: "open" }, { status: "dismissed" });
  return ok(res, { dismissed: done.modifiedCount });
};
