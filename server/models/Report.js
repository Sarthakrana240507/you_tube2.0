import mongoose from "mongoose";

export const REPORT_REASONS = ["spam", "harassment", "hate", "violence", "sexual", "copyright", "misleading", "other"];

const schema = new mongoose.Schema(
  {
    reporter: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
    videoid: { type: mongoose.Schema.Types.ObjectId, ref: "Video", required: true },
    reason: { type: String, enum: REPORT_REASONS, required: true },
    details: { type: String, default: "", maxlength: 1000 },
    // Moderators change this from the admin dashboard (Phase 12).
    status: { type: String, enum: ["open", "resolved", "dismissed"], default: "open" },
  },
  { timestamps: true }
);

// One report per person and video.
schema.index({ reporter: 1, videoid: 1 }, { unique: true });
schema.index({ status: 1, createdAt: -1 });

export default mongoose.model("report", schema);
