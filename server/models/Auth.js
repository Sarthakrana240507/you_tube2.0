import mongoose from "mongoose";

const link = { type: String, default: "" };

const userSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, trim: true },
    username: { type: String, trim: true, lowercase: true },
    image: String,
    phone: String,

    // Authentication. The hash is never loaded unless asked for.
    passwordHash: { type: String, select: false },
    firebaseUid: String,
    emailVerified: { type: Boolean, default: false },
    role: { type: String, enum: ["user", "admin"], default: "user" },
    status: { type: String, enum: ["active", "suspended"], default: "active" },

    // Channel
    channelname: String,
    description: String,
    // A wide picture shown above the channel page: a web address, from Cloudinary or this server.
    banner: String,
    // Set by an administrator; shows the verification mark.
    verified: { type: Boolean, default: false },
    subscriberCount: { type: Number, default: 0, min: 0 },
    // Whether new videos accept comments unless the creator says otherwise.
    commentsOnByDefault: { type: Boolean, default: true },
    // Which activity creates a notification.
    notificationPrefs: {
      subscribers: { type: Boolean, default: true },
      comments: { type: Boolean, default: true },
      replies: { type: Boolean, default: true },
      videos: { type: Boolean, default: true },
      likes: { type: Boolean, default: true },
    },
    // While paused, nothing new is added to the person's watch history.
    historyPaused: { type: Boolean, default: false },
    socialLinks: { website: link, github: link, twitter: link, instagram: link, youtube: link },
    joinedon: { type: Date, default: Date.now },

    // Downloads and premium
    downloads: [{ type: mongoose.Schema.Types.ObjectId, ref: "Video" }],
    lastDownload: { type: Date, default: null },
    isPremium: { type: Boolean, default: false },
    plan: { type: String, enum: ["Free", "Bronze", "Silver", "Gold"], default: "Free" },
  },
  { timestamps: true }
);

userSchema.index({ username: 1 }, { unique: true, partialFilterExpression: { username: { $type: "string" } } });

export default mongoose.model("user", userSchema);
