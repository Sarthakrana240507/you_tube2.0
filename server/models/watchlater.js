import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    viewer: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
    videoid: { type: mongoose.Schema.Types.ObjectId, ref: "Video", required: true },
  },
  { timestamps: true }
);

// One entry per user and video.
schema.index({ viewer: 1, videoid: 1 }, { unique: true });

export default mongoose.model("watchlater", schema);
