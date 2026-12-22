import mongoose from "mongoose";

const voters = [{ type: mongoose.Schema.Types.ObjectId, ref: "user" }];

const commentSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, trim: true },
    language: { type: String, default: "auto" },
    city: { type: String, default: "Unknown" },
    videoId: { type: mongoose.Schema.Types.ObjectId, ref: "Video", required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
    // Replies point to the comment they answer. Top-level comments have no parent.
    parentId: { type: mongoose.Schema.Types.ObjectId, ref: "Comment", default: null },
    depth: { type: Number, default: 0 },
    replyCount: { type: Number, default: 0 },
    // The creator can pin one top-level comment on each video.
    pinned: { type: Boolean, default: false },
    editedAt: Date,
    likes: { type: Number, default: 0 },
    dislikes: { type: Number, default: 0 },
    // Who voted, so that each account counts once. Never sent to clients.
    likedBy: { type: voters, select: false },
    dislikedBy: { type: voters, select: false },
  },
  { timestamps: true }
);

commentSchema.index({ videoId: 1, createdAt: -1 });
commentSchema.index({ videoId: 1, parentId: 1, createdAt: -1 });
commentSchema.index({ parentId: 1, createdAt: 1 });

export default mongoose.model("Comment", commentSchema);
