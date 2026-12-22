import mongoose from "mongoose";

const historySchema = new mongoose.Schema(
  {
    viewer: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
    videoid: { type: mongoose.Schema.Types.ObjectId, ref: "Video", required: true },
    watchedAt: { type: Date, default: Date.now },
    // Where the viewer stopped, in seconds, and how long they have watched this video in all.
    position: { type: Number, default: 0, min: 0 },
    watchSeconds: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

historySchema.index({ viewer: 1, watchedAt: -1 });
historySchema.index({ viewer: 1, videoid: 1 });

export default mongoose.model("history", historySchema);
