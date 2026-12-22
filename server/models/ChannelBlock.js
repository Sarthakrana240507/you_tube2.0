import mongoose from "mongoose";

// A channel owner hiding a person: their comments on the owner's videos disappear and they cannot
// add new ones.
const schema = new mongoose.Schema(
  {
    channel: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
    blocked: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
  },
  { timestamps: true }
);

schema.index({ channel: 1, blocked: 1 }, { unique: true });

export default mongoose.model("channelblock", schema);
