import axios from "axios";
import Comment from "../models/Comment.js";
import Video from "../models/Video.js";
import users from "../models/Auth.js";
import { ApiError, ok } from "../utils/http.js";
import { findViewable } from "../services/access.js";
import { getCityFromIP } from "../utils/getCity.js";
import { escapeHtml, sendMail } from "../services/mailer.js";

const AUTHOR = { path: "userId", select: "name channelname image" };
const DISLIKES_BEFORE_REMOVAL = 2;

export const listComments = async (req, res) => {
  await findViewable(req.valid.params.videoId, req.user, "_id");
  const comments = await Comment.find({ videoId: req.valid.params.videoId })
    .sort({ createdAt: -1 })
    .populate(AUTHOR)
    .lean();
  return ok(res, comments);
};

const toPlain = (comment) => {
  const { likedBy: _likedBy, dislikedBy: _dislikedBy, ...plain } = comment.toObject();
  return plain;
};

export const createComment = async (req, res) => {
  const { text, videoId, language } = req.valid.body;
  const video = await findViewable(videoId, req.user, "commentsEnabled");
  if (video.commentsEnabled === false) throw new ApiError(403, "Comments are turned off for this video", "COMMENTS_OFF");

  const city = await getCityFromIP(req.ip);
  const comment = await Comment.create({ text, videoId, userId: req.user._id, language, city });
  return ok(res, toPlain(await comment.populate(AUTHOR)), 201);
};

const isAuthor = (comment, user) => String(comment.userId) === String(user._id);

export const editComment = async (req, res) => {
  const comment = await Comment.findById(req.valid.params.id);
  if (!comment) throw new ApiError(404, "Comment not found");
  if (!isAuthor(comment, req.user)) throw new ApiError(403, "You can only edit your own comments");
  comment.text = req.valid.body.text;
  await comment.save();
  return ok(res, toPlain(await comment.populate(AUTHOR)));
};

// The author, the video's uploader and administrators may delete a comment.
export const deleteComment = async (req, res) => {
  const comment = await Comment.findById(req.valid.params.id);
  if (!comment) throw new ApiError(404, "Comment not found");
  const ownsVideo = await Video.exists({ _id: comment.videoId, uploader: String(req.user._id) });
  if (!isAuthor(comment, req.user) && !ownsVideo && req.user.role !== "admin") {
    throw new ApiError(403, "You cannot delete this comment");
  }
  await comment.deleteOne();
  return ok(res, { removed: true });
};

/** Adds or removes this user's vote. A like and a dislike exclude each other. */
async function vote(req, field, opposite) {
  const { id } = req.valid.params;
  const userId = req.user._id;
  const target = await Comment.findById(id).select("videoId").lean();
  if (!target) throw new ApiError(404, "Comment not found");
  await findViewable(target.videoId, req.user, "_id");
  const undone = await Comment.updateOne({ _id: id, [field]: userId }, { $pull: { [field]: userId } });
  if (!undone.modifiedCount) {
    await Comment.updateOne({ _id: id }, { $addToSet: { [field]: userId }, $pull: { [opposite]: userId } });
  }

  const comment = await Comment.findById(id).select("+likedBy +dislikedBy");
  if (!comment) throw new ApiError(404, "Comment not found");
  comment.likes = comment.likedBy.length;
  comment.dislikes = comment.dislikedBy.length;
  await comment.save();
  return comment;
}

export const likeComment = async (req, res) => {
  const comment = await vote(req, "likedBy", "dislikedBy");
  return ok(res, { removed: false, likes: comment.likes, dislikes: comment.dislikes });
};

export const dislikeComment = async (req, res) => {
  const comment = await vote(req, "dislikedBy", "likedBy");
  if (comment.dislikes < DISLIKES_BEFORE_REMOVAL) {
    return ok(res, { removed: false, likes: comment.likes, dislikes: comment.dislikes });
  }

  const author = await users.findById(comment.userId).select("name email").lean();
  await comment.deleteOne();
  if (author?.email) {
    await sendMail({
      fromName: "YourTube Moderator",
      to: author.email,
      subject: "Comment Automatically Removed",
      html: `<p>Hi <strong>${escapeHtml(author.name || "User")}</strong>,</p>
             <p>Your comment was automatically removed because it received multiple dislikes.</p>
             <blockquote>${escapeHtml(comment.text)}</blockquote>`,
    });
  }
  return ok(res, { removed: true });
};

export const translateComment = async (req, res) => {
  const { text, targetLang } = req.valid.body;
  try {
    const response = await axios.get("https://translate.googleapis.com/translate_a/single", {
      params: { client: "gtx", sl: "auto", tl: targetLang, dt: "t", q: text },
      timeout: 8000,
    });
    const translatedText = response.data[0].map((segment) => segment[0]).join("");
    return ok(res, { translatedText: translatedText || text });
  } catch {
    throw new ApiError(502, "Translation is unavailable right now");
  }
};
