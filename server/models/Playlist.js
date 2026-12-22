import mongoose from "mongoose";

export const PLAYLIST_VISIBILITY = ["public", "unlisted", "private"];

// Private playlists are for their owner only; unlisted ones can be opened by anyone with the link;
// public ones are also listed on the owner's channel.
const schema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 500, default: "" },
    visibility: { type: String, enum: PLAYLIST_VISIBILITY, default: "private" },
  },
  { timestamps: true }
);

schema.index({ owner: 1, updatedAt: -1 });
schema.index({ owner: 1, visibility: 1 });

export default mongoose.model("playlist", schema);
