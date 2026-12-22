import mongoose from "mongoose";

// What one viewer has watched of one video recently. A view is counted once per record, and the
// record is removed a day after it was made, so the same person can add a view again the next day.
const schema = new mongoose.Schema({
  videoid: { type: mongoose.Schema.Types.ObjectId, ref: "Video", required: true },
  // "u:<user id>" for accounts, "a:<hash of address and browser>" for visitors.
  viewer: { type: String, required: true },
  watched: { type: Number, default: 0 },
  lastPingAt: { type: Date, default: Date.now },
  counted: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now, expires: 24 * 60 * 60 },
});

schema.index({ videoid: 1, viewer: 1 }, { unique: true });

export default mongoose.model("viewlog", schema);
