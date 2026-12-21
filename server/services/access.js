import Video from "../models/Video.js";
import { ApiError } from "../utils/http.js";

// Who may see a video. Every list and every per-video action goes through these rules.

export const isOwner = (video, user) =>
  Boolean(user) &&
  [video.userId?._id ?? video.userId, video.uploader].some((id) => id && String(id) === String(user._id));

export const isManager = (video, user) => isOwner(video, user) || user?.role === "admin";

const released = (video, now = new Date()) =>
  !video.status || video.status === "published" || (video.status === "scheduled" && video.publishAt <= now);

const playable = (video) => !video.processing?.state || video.processing.state === "ready";

export function canView(video, user) {
  if (isManager(video, user)) return true;
  if (video.visibility === "private" || !released(video) || !playable(video)) return false;
  return video.audience !== "adult" || Boolean(user);
}

/** The database form of "appears in feeds and search". Unlisted videos are reached by link only. */
export function listedFilter({ viewer, now = new Date() } = {}) {
  return {
    $and: [
      { visibility: { $in: ["public", null] } },
      { $or: [{ status: { $in: ["published", null] } }, { status: "scheduled", publishAt: { $lte: now } }] },
      { "processing.state": { $in: ["ready", null] } },
      ...(viewer ? [] : [{ audience: { $ne: "adult" } }]),
    ],
  };
}

/** The video, if this person may see it. A hidden video looks the same as a missing one. */
export async function findViewable(id, user, select) {
  const video = await Video.findById(id)
    .select(select ? `${select} userId uploader visibility status publishAt audience processing` : {})
    .lean();
  if (video && canView(video, user)) return video;
  if (video && video.audience === "adult" && !user && canView({ ...video, audience: "everyone" }, user)) {
    throw new ApiError(403, "Sign in to watch this age-restricted video", "SIGN_IN_REQUIRED");
  }
  throw new ApiError(404, "Video not found");
}
