import mongoose from "mongoose";

const historySchema = new mongoose.Schema(
  {
    viewer: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
    videoid: { type: mongoose.Schema.Types.ObjectId, ref: "Video", required: true },
    watchedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

historySchema.index({ viewer: 1, watchedAt: -1 });
historySchema.index({ viewer: 1, videoid: 1 });

export default mongoose.model("history", historySchema);
