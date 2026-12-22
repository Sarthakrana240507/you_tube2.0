// Comments: threads of replies, sorting, pinning, reporting, and the creator's moderation.
import axios from "axios";
import ChannelBlock from "../models/ChannelBlock.js";
import Comment from "../models/Comment.js";
import CommentReport from "../models/CommentReport.js";
import Video from "../models/Video.js";
import users from "../models/Auth.js";
import { ApiError, ok } from "../utils/http.js";
import { findViewable, isManager } from "../services/access.js";
import { getCityFromIP } from "../utils/getCity.js";
import { escapeHtml, sendMail } from "../services/mailer.js";
import { forgetComments, notifyQuietly } from "../services/notifications.js";

const AUTHOR = { path: "userId", select: "name channelname image" };
const DISLIKES_BEFORE_REMOVAL = 2;
// Replies can nest this deep (a comment, its reply, and so on); deeper ones join the same level.
const MAX_DEPTH = 3;

const ownerOf = (video) => String(video.userId?._id ?? video.userId ?? video.uploader);

/** People the channel owner has hidden. Their comments are not shown and they cannot add more. */
const hiddenFrom = (owner) => ChannelBlock.find({ channel: owner }).distinct("blocked");

/** Comments as the website shows them: with who wrote them and how this viewer voted. */
async function present(rows, viewer, owner) {
  const ids = rows.map((row) => row._id);
  const voted = async (field) =>
    viewer ? new Set((await Comment.find({ _id: { $in: ids }, [field]: viewer._id }).select("_id").lean()).map((row) => String(row._id))) : new Set();
  const [liked, disliked] = await Promise.all([voted("likedBy"), voted("dislikedBy")]);
  return rows.map(({ likedBy: _liked, dislikedBy: _disliked, ...comment }) => ({
    ...comment,
    isCreator: String(comment.userId?._id ?? comment.userId) === owner,
    myVote: liked.has(String(comment._id)) ? "like" : disliked.has(String(comment._id)) ? "dislike" : null,
  }));
}

const page = ({ rows, limit, number, extra }) => ({ items: rows.slice(0, limit), page: number, hasMore: rows.length > limit, ...extra });

export const listComments = async (req, res) => {
  const video = await findViewable(req.valid.params.videoId, req.user, "_id");
  const { sort, page: number, limit, before } = req.valid.query;
  const owner = ownerOf(video);
  const hidden = await hiddenFrom(owner);
  // Comments added while someone reads do not shift the pages they are on.
  const now = before ? new Date(before) : new Date();
  const base = { videoId: video._id, createdAt: { $lte: now }, ...(hidden.length ? { userId: { $nin: hidden } } : {}) };
  const topLevel = { ...base, parentId: null };
  const order = sort === "top" ? { pinned: -1, likes: -1, createdAt: -1, _id: -1 } : { pinned: -1, createdAt: -1, _id: -1 };

  const [rows, total] = await Promise.all([
    Comment.find(topLevel).sort(order).skip((number - 1) * limit).limit(limit + 1).populate(AUTHOR).lean(),
    Comment.countDocuments(base),
  ]);
  const shown = page({ rows, limit, number, extra: { total, before: now.toISOString() } });
  shown.items = await present(shown.items, req.user, owner);
  return ok(res, shown);
};

export const listReplies = async (req, res) => {
  const parent = await Comment.findById(req.valid.params.id).select("videoId").lean();
  if (!parent) throw new ApiError(404, "Comment not found");
  const video = await findViewable(parent.videoId, req.user, "_id");
  const { page: number, limit } = req.valid.query;
  const owner = ownerOf(video);
  const hidden = await hiddenFrom(owner);
  const rows = await Comment.find({ parentId: parent._id, ...(hidden.length ? { userId: { $nin: hidden } } : {}) })
    .sort({ createdAt: 1, _id: 1 })
    .skip((number - 1) * limit)
    .limit(limit + 1)
    .populate(AUTHOR)
    .lean();
  const shown = page({ rows, limit, number });
  shown.items = await present(shown.items, req.user, owner);
  return ok(res, shown);
};

export const createComment = async (req, res) => {
  const { text, videoId, language, parentId } = req.valid.body;
  const video = await findViewable(videoId, req.user, "commentsEnabled");
  if (video.commentsEnabled === false) throw new ApiError(403, "Comments are turned off for this video", "COMMENTS_OFF");
  const owner = ownerOf(video);
  if (await ChannelBlock.exists({ channel: owner, blocked: req.user._id })) {
    throw new ApiError(403, "You cannot comment on this channel's videos", "BLOCKED");
  }

  // Where the reply goes: under the comment, or beside it when the thread is already as deep as allowed.
  let parent = null;
  let attachTo = null;
  let depth = 0;
  if (parentId) {
    parent = await Comment.findOne({ _id: parentId, videoId }).select("userId depth parentId").lean();
    if (!parent) throw new ApiError(404, "Comment not found");
    attachTo = parent.depth >= MAX_DEPTH ? parent.parentId : parent._id;
    depth = parent.depth >= MAX_DEPTH ? parent.depth : parent.depth + 1;
  }

  const city = await getCityFromIP(req.ip);
  const created = await Comment.create({ text, videoId, userId: req.user._id, language, city, parentId: attachTo, depth });
  if (attachTo) await Comment.updateOne({ _id: attachTo }, { $inc: { replyCount: 1 } });

  // The author of the comment that was answered hears about a reply; the creator hears about new comments.
  if (parent) notifyQuietly({ user: parent.userId, type: "reply", actor: req.user._id, video: videoId, comment: created._id });
  else notifyQuietly({ user: owner, type: "comment", actor: req.user._id, video: videoId, comment: created._id });

  const plain = (await created.populate(AUTHOR)).toObject();
  return ok(res, (await present([plain], req.user, owner))[0], 201);
};

const isAuthor = (comment, user) => String(comment.userId) === String(user._id);

export const editComment = async (req, res) => {
  const comment = await Comment.findById(req.valid.params.id);
  if (!comment) throw new ApiError(404, "Comment not found");
  if (!isAuthor(comment, req.user)) throw new ApiError(403, "You can only edit your own comments");
  comment.text = req.valid.body.text;
  comment.editedAt = new Date();
  await comment.save();
  const video = await Video.findById(comment.videoId).select("userId uploader").lean();
  const plain = (await comment.populate(AUTHOR)).toObject();
  return ok(res, (await present([plain], req.user, ownerOf(video ?? {})))[0]);
};

/** Removes a comment, its replies, and what refers to them. Returns how many were removed. */
async function removeThread(comment) {
  const ids = [comment._id];
  for (let level = [comment._id]; level.length; ) {
    level = (await Comment.find({ parentId: { $in: level } }).select("_id").lean()).map((row) => row._id);
    ids.push(...level);
  }
  await Comment.deleteMany({ _id: { $in: ids } });
  if (comment.parentId) await Comment.updateOne({ _id: comment.parentId, replyCount: { $gt: 0 } }, { $inc: { replyCount: -1 } });
  await Promise.all([CommentReport.deleteMany({ commentid: { $in: ids } }), forgetComments(ids)]);
  return ids.length;
}

// The author, the video's owner and administrators may delete a comment.
export const deleteComment = async (req, res) => {
  const comment = await Comment.findById(req.valid.params.id);
  if (!comment) throw new ApiError(404, "Comment not found");
  const video = await Video.findById(comment.videoId).select("userId uploader").lean();
  if (!isAuthor(comment, req.user) && !(video && isManager(video, req.user))) {
    throw new ApiError(403, "You cannot delete this comment");
  }
  return ok(res, { removed: true, removedCount: await removeThread(comment) });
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

const voteState = (comment, userId, field) => (comment[field].some((id) => String(id) === String(userId)) ? (field === "likedBy" ? "like" : "dislike") : null);

export const likeComment = async (req, res) => {
  const comment = await vote(req, "likedBy", "dislikedBy");
  return ok(res, { removed: false, likes: comment.likes, dislikes: comment.dislikes, myVote: voteState(comment, req.user._id, "likedBy") });
};

export const dislikeComment = async (req, res) => {
  const comment = await vote(req, "dislikedBy", "likedBy");
  if (comment.dislikes < DISLIKES_BEFORE_REMOVAL) {
    return ok(res, { removed: false, likes: comment.likes, dislikes: comment.dislikes, myVote: voteState(comment, req.user._id, "dislikedBy") });
  }

  const author = await users.findById(comment.userId).select("name email").lean();
  const removedCount = await removeThread(comment);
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
  return ok(res, { removed: true, removedCount });
};

async function pinning(req, pinned) {
  const comment = await Comment.findById(req.valid.params.id);
  if (!comment) throw new ApiError(404, "Comment not found");
  const video = await Video.findById(comment.videoId).select("userId uploader").lean();
  if (!video || !isManager(video, req.user)) throw new ApiError(403, "Only the video's owner can pin comments");
  if (comment.parentId) throw new ApiError(400, "Only a top-level comment can be pinned");
  // One pinned comment per video.
  if (pinned) await Comment.updateMany({ videoId: comment.videoId, pinned: true }, { pinned: false });
  comment.pinned = pinned;
  await comment.save();
  return { pinned };
}

export const pinComment = async (req, res) => ok(res, await pinning(req, true));
export const unpinComment = async (req, res) => ok(res, await pinning(req, false));

export const reportComment = async (req, res) => {
  const comment = await Comment.findById(req.valid.params.id).select("videoId userId").lean();
  if (!comment) throw new ApiError(404, "Comment not found");
  await findViewable(comment.videoId, req.user, "_id");
  if (isAuthor(comment, req.user)) throw new ApiError(400, "You cannot report your own comment");
  const { reason, details = "" } = req.valid.body;
  // Reporting again updates the earlier report and reopens it.
  await CommentReport.updateOne(
    { reporter: req.user._id, commentid: comment._id },
    { videoid: comment.videoId, reason, details, status: "open" },
    { upsert: true }
  );
  return ok(res, { reported: true });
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
