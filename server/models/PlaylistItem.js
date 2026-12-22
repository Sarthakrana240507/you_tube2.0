import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    playlist: { type: mongoose.Schema.Types.ObjectId, ref: "playlist", required: true },
    videoid: { type: mongoose.Schema.Types.ObjectId, ref: "Video", required: true },
    // The place in the playlist. Items saved before Phase 7 have none and come first, in the order they were added.
    position: Number,
  },
  { timestamps: true }
);

// A video appears once in a playlist.
schema.index({ playlist: 1, videoid: 1 }, { unique: true });
schema.index({ playlist: 1, position: 1, createdAt: 1 });

export default mongoose.model("playlistitem", schema);
