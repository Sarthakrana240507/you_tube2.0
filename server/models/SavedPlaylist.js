import mongoose from "mongoose";

// Someone else's playlist that a person keeps in their library.
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
    playlist: { type: mongoose.Schema.Types.ObjectId, ref: "playlist", required: true },
  },
  { timestamps: true }
);

schema.index({ user: 1, playlist: 1 }, { unique: true });
schema.index({ playlist: 1 });

export default mongoose.model("savedplaylist", schema);
