import mongoose from "mongoose";
import { REPORT_REASONS } from "./Report.js";

const schema = new mongoose.Schema(
  {
    reporter: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
    commentid: { type: mongoose.Schema.Types.ObjectId, ref: "Comment", required: true },
    videoid: { type: mongoose.Schema.Types.ObjectId, ref: "Video", required: true },
    reason: { type: String, enum: REPORT_REASONS, required: true },
    details: { type: String, default: "", maxlength: 1000 },
    // Moderators change this from the admin dashboard (Phase 12).
    status: { type: String, enum: ["open", "resolved", "dismissed"], default: "open" },
  },
  { timestamps: true }
);

// One report per person and comment.
schema.index({ reporter: 1, commentid: 1 }, { unique: true });
schema.index({ status: 1, createdAt: -1 });

export default mongoose.model("commentreport", schema);
