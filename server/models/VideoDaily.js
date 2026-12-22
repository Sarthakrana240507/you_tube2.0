import mongoose from "mongoose";

export const SOURCES = ["home", "search", "subscriptions", "related", "channel", "library", "external", "direct"];

// What happened to one video on one day (UTC), recorded as it happens: counted views, the watch time
// credited by the server, and where the views came from. Creator Studio analytics are sums of these.
// Nothing is recorded before Phase 6, so earlier days are simply missing.
const schema = new mongoose.Schema({
  videoid: { type: mongoose.Schema.Types.ObjectId, ref: "Video", required: true },
  // The channel's owner, so that a whole channel can be summed without looking up its videos.
  owner: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
  day: { type: Date, required: true },
  views: { type: Number, default: 0 },
  watchSeconds: { type: Number, default: 0 },
  sources: Object.fromEntries(SOURCES.map((name) => [name, { type: Number, default: 0 }])),
});

schema.index({ videoid: 1, day: 1 }, { unique: true });
schema.index({ owner: 1, day: 1 });

export default mongoose.model("videodaily", schema);
