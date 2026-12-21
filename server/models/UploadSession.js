import mongoose from "mongoose";

// An upload that has been announced but not finished. Removed on completion, cancel or expiry.
const schema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
    videoid: { type: mongoose.Schema.Types.ObjectId, ref: "Video", required: true },
    provider: { type: String, enum: ["local", "cloudinary"], default: "local" },
    extension: { type: String, required: true },
    size: { type: Number, required: true },
    received: { type: Boolean, default: false },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

schema.index({ owner: 1 });
schema.index({ expiresAt: 1 });

export default mongoose.model("uploadsession", schema);
