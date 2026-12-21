import mongoose from "mongoose";

/** Single-use secrets for e-mail verification, password reset and sign-in codes. */
const authTokenSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "user", required: true },
    type: { type: String, enum: ["verify", "reset", "otp"], required: true },
    hash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
authTokenSchema.index({ user: 1, type: 1 });
authTokenSchema.index({ hash: 1 });

export default mongoose.model("AuthToken", authTokenSchema);
