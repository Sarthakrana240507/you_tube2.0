import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    playlist: { type: mongoose.Schema.Types.ObjectId, ref: "playlist", required: true },
    videoid: { type: mongoose.Schema.Types.ObjectId, ref: "Video", required: true },
  },
  { timestamps: true }
);

// A video appears once in a playlist.
schema.index({ playlist: 1, videoid: 1 }, { unique: true });

export default mongoose.model("playlistitem", schema);
