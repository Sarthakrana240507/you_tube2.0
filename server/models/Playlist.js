import mongoose from "mongoose";

// Playlists are private to their owner until visibility settings arrive (Phase 7).
const schema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
    title: { type: String, required: true, trim: true, maxlength: 100 },
  },
  { timestamps: true }
);

schema.index({ owner: 1, updatedAt: -1 });

export default mongoose.model("playlist", schema);
