import mongoose from "mongoose";

// Subtitles are small text files, so they are kept in the database rather than on disk.
const schema = new mongoose.Schema(
  {
    videoid: { type: mongoose.Schema.Types.ObjectId, ref: "Video", required: true },
    language: { type: String, required: true },
    label: { type: String, required: true },
    // WebVTT text.
    content: { type: String, required: true },
  },
  { timestamps: true }
);

schema.index({ videoid: 1, createdAt: 1 });

export default mongoose.model("caption", schema);
