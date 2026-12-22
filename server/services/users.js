import { randomInt } from "node:crypto";
import users from "../models/Auth.js";

export async function uniqueUsername(seed) {
  const base = (seed || "user").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20) || "user";
  let candidate = base.length < 3 ? `${base}user` : base;
  while (await users.exists({ username: candidate })) candidate = `${base}${randomInt(1000, 100000)}`;
  return candidate;
}

/** What an account owner may see about themselves. */
export const toAccount = (user) => ({
  _id: user._id,
  email: user.email,
  name: user.name,
  username: user.username,
  image: user.image,
  banner: user.banner,
  channelname: user.channelname,
  description: user.description,
  socialLinks: user.socialLinks,
  subscriberCount: user.subscriberCount,
  joinedon: user.joinedon,
  role: user.role,
  verified: user.verified,
  emailVerified: user.emailVerified,
  isPremium: user.isPremium,
  plan: user.plan,
  downloads: user.downloads,
  lastDownload: user.lastDownload,
});

/** What anyone may see. */
export const PUBLIC_FIELDS = "name username channelname description image banner joinedon subscriberCount socialLinks verified";
