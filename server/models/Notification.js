import mongoose from "mongoose";

export const NOTIFICATION_TYPES = ["subscriber", "comment", "reply", "video", "like"];

const schema = new mongoose.Schema(
  {
    // Who is told, who did it, and what it was about.
    user: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "user" },
    video: { type: mongoose.Schema.Types.ObjectId, ref: "Video" },
    comment: { type: mongoose.Schema.Types.ObjectId, ref: "Comment" },
    // Stops the same thing being announced twice (the same person liking a video again).
    key: String,
    read: { type: Boolean, default: false },
    // Notifications are kept for 90 days.
    createdAt: { type: Date, default: Date.now, expires: 90 * 24 * 60 * 60 },
  },
  { timestamps: false }
);

schema.index({ user: 1, createdAt: -1 });
schema.index({ user: 1, read: 1 });
schema.index({ user: 1, key: 1 }, { unique: true, partialFilterExpression: { key: { $type: "string" } } });

export default mongoose.model("notification", schema);
