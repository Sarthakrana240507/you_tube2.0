import mongoose from "mongoose";
import { CATEGORIES } from "../utils/categories.js";

export const VISIBILITY = ["public", "unlisted", "private"];
export const STATUS = ["draft", "scheduled", "published"];
export const AUDIENCE = ["everyone", "kids", "adult"];
export const LICENSES = ["standard", "cc-by"];

const videoSchema = new mongoose.Schema(
  {
    title: String,
    videotitle: String,
    filename: String,
    filepath: String,
    filetype: String,
    filesize: String,
    videochanel: String,
    uploader: String,
    description: String,
    category: { type: String, enum: CATEGORIES, default: "other" },
    // Seconds. Reported by the browser at upload until the server measures it (Phase 3).
    duration: { type: Number, min: 0 },
    videoUrl: String,
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "user" },

    // Publishing. Records from before Phase 3 have none of these and count as public and published.
    tags: { type: [String], default: undefined },
    visibility: { type: String, enum: VISIBILITY, default: "public" },
    status: { type: String, enum: STATUS, default: "published" },
    publishAt: Date,
    publishedAt: Date,
    audience: { type: String, enum: AUDIENCE, default: "everyone" },
    language: { type: String, default: "" },
    license: { type: String, enum: LICENSES, default: "standard" },
    commentsEnabled: { type: Boolean, default: true },

    // The stored file and what was made from it. Never sent to clients as it is.
    media: {
      provider: { type: String, enum: ["local", "cloudinary"] },
      publicId: String,
      source: String,
      width: Number,
      height: Number,
      renditions: { type: [{ _id: false, quality: Number, width: Number, height: Number }], default: undefined },
      thumbnail: String,
      customThumbnail: String,
    },
    processing: {
      state: { type: String, enum: ["uploading", "queued", "processing", "ready", "failed"] },
      progress: Number,
      error: String,
      attempts: Number,
    },
    // Set when subscribers have been told about this video.
    notifiedAt: Date,
    views: { type: Number, default: 0, min: 0 },
    // Time all viewers have spent watching it, in seconds.
    watchSeconds: { type: Number, default: 0, min: 0 },
    Like: { type: Number, default: 0, min: 0 },
    Dislike: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

videoSchema.index({ createdAt: -1 });
videoSchema.index({ uploader: 1, createdAt: -1 });
videoSchema.index({ category: 1, createdAt: -1 });
videoSchema.index({ userId: 1, createdAt: -1 });
videoSchema.index({ "processing.state": 1 });

export default mongoose.model("Video", videoSchema);
