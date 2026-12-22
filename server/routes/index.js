import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { optionalAuth, requireAuth, requireRole } from "../middleware/auth.js";
import { limiter } from "../middleware/rateLimit.js";
import { validate, objectId } from "../middleware/validate.js";
import { ApiError, asyncHandler as h } from "../utils/http.js";
import { isValidComment } from "../utils/validateComment.js";
import { createAuthRouter } from "./auth.js";
import * as user from "../controllers/user.js";
import * as video from "../controllers/video.js";
import * as comment from "../controllers/comment.js";
import * as like from "../controllers/like.js";
import * as later from "../controllers/watchlater.js";
import * as history from "../controllers/history.js";
import * as download from "../controllers/download.js";
import * as payment from "../controllers/payment.js";
import * as playlist from "../controllers/playlist.js";
import * as report from "../controllers/report.js";
import * as captions from "../controllers/captions.js";
import * as subscription from "../controllers/subscription.js";
import * as community from "../controllers/community.js";
import * as notification from "../controllers/notification.js";
import { SOURCES } from "../models/VideoDaily.js";
import * as creator from "../controllers/analytics.js";
import * as studio from "../controllers/studio.js";
import * as uploads from "../controllers/upload.js";
import { AUDIENCE, LICENSES, STATUS, VISIBILITY } from "../models/Video.js";
import { PLAYLIST_VISIBILITY } from "../models/Playlist.js";
import { REPORT_REASONS } from "../models/Report.js";
import { CATEGORIES } from "../utils/categories.js";

const text = (max) => z.string().trim().min(1, "Required").max(max);
const byId = validate({ params: z.object({ id: objectId }) });
const byCaption = validate({ params: z.object({ id: objectId, captionId: objectId }) });
const byChannel = validate({ params: z.object({ channelId: objectId }) });
const byVideo = validate({ params: z.object({ videoId: objectId }) });
const commentText = text(2000).refine(isValidComment, "Comment contains invalid characters");
const amount = z.coerce.number().refine((n) => n in payment.PLANS, "Unknown plan amount");
const link = z.union([z.literal(""), z.url({ protocol: /^https?$/ }).max(300)]);

const profile = z.object({
  name: text(100).optional(),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/, "3 to 30 letters, numbers or underscores").optional(),
  channelname: text(50).optional(),
  description: z.string().trim().max(1000).optional(),
  socialLinks: z.object({ website: link, github: link, twitter: link, instagram: link, youtube: link }).partial().optional(),
});

const paging = {
  page: z.coerce.number().int().min(1).max(500).default(1),
  limit: z.coerce.number().int().min(1).max(48).default(12),
  before: z.iso.datetime().optional(),
};
const feedQuery = z.object({
  q: z.string().trim().max(100).optional(),
  uploader: objectId.optional(),
  category: z.enum(CATEGORIES).optional(),
  sort: z.enum(["recent", "popular", "trending", "recommended"]).default("recent"),
  ...paging,
});
// Video details, shared by upload and edit. No defaults here: an edit changes only what it sends.
const details = {
  videotitle: text(150),
  description: z.string().trim().max(5000).optional(),
  category: z.enum(CATEGORIES).optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(15).optional(),
  visibility: z.enum(VISIBILITY).optional(),
  audience: z.enum(AUDIENCE).optional(),
  language: z.union([z.literal(""), z.string().regex(/^[a-z]{2,3}$/, "Use a language code such as en or hi")]).optional(),
  license: z.enum(LICENSES).optional(),
  commentsEnabled: z.boolean().optional(),
};
const commentPaging = {
  page: z.coerce.number().int().min(1).max(500).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
};
const byUser = validate({ params: z.object({ userId: objectId }) });
const byPlaylistVideo = validate({ params: z.object({ id: objectId, videoId: objectId }) });

const avatar = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
const banner = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });

export function createRouter({ config, upload, verifyGoogleToken }) {
  const r = Router();

  r.use("/auth", createAuthRouter(config, { verifyGoogleToken }));

  // Users. "me" routes come first so that it is not read as an id.
  r.get("/users/me", requireAuth, user.getMe);
  r.patch("/users/me", requireAuth, validate({ body: profile }), h(user.updateMe));
  r.post("/users/me/avatar", requireAuth, avatar.single("image"), h(user.uploadAvatar));
  r.post("/users/me/banner", requireAuth, banner.single("image"), h(user.uploadBanner));
  r.delete("/users/me/banner", requireAuth, h(user.removeBanner));
  r.get("/users/:id", byId, h(user.getPublicProfile));
  r.get("/users/:id/playlists", optionalAuth, byId, h(playlist.listChannelPlaylists));
  r.patch("/users/:id/role", requireAuth, requireRole("admin"), validate({ params: z.object({ id: objectId }), body: z.object({ role: z.enum(["user", "admin"]) }) }), h(user.setRole));

  r.patch("/users/:id/verified", requireAuth, requireRole("admin"), validate({ params: z.object({ id: objectId }), body: z.object({ verified: z.boolean() }) }), h(user.setVerified));

  // Videos
  r.get("/videos", optionalAuth, validate({ query: feedQuery }), h(video.listVideos));

  // Uploading
  r.post(
    "/uploads",
    requireAuth,
    video.requireChannel,
    validate({ body: z.object({ fileName: text(255), size: z.number().int().positive(), publish: z.boolean().default(false), ...details, videotitle: text(150) }) }),
    h(uploads.createSession)
  );
  r.post("/uploads/:id/file", requireAuth, byId, uploads.requireSession, upload.single("file"), h(uploads.receiveFile));
  r.post("/uploads/:id/complete", requireAuth, byId, h(uploads.completeUpload));
  r.delete("/uploads/:id", requireAuth, byId, h(uploads.cancelSession));

  // The creator's own videos
  r.get("/studio/videos", requireAuth, h(studio.listMine));
  r.get("/studio/videos/:id", requireAuth, byId, h(studio.getMine));
  r.patch(
    "/videos/:id",
    requireAuth,
    validate({
      params: z.object({ id: objectId }),
      body: z.object({ ...details, videotitle: text(150), status: z.enum(STATUS), publishAt: z.iso.datetime({ offset: true }) }).partial(),
    }),
    h(studio.updateVideo)
  );
  r.delete("/videos/:id", requireAuth, byId, h(studio.removeVideo));
  r.post("/videos/:id/thumbnail", requireAuth, byId, avatar.single("image"), h(studio.setThumbnail));
  r.delete("/videos/:id/thumbnail", requireAuth, byId, h(studio.removeThumbnail));
  r.post("/videos/:id/reprocess", requireAuth, byId, h(studio.reprocess));

  r.post("/videos/external", requireAuth, requireRole("admin"), validate({ body: z.object({ title: text(150), videoUrl: z.url({ protocol: /^https?$/ }) }) }), h(video.addExternalVideo));
  r.get("/videos/:id", optionalAuth, byId, h(video.getVideo));
  r.post(
    "/videos/:id/watch",
    optionalAuth,
    limiter(240, 60 * 1000),
    validate({ params: z.object({ id: objectId }), body: z.object({ position: z.number().min(0).max(1e6), watched: z.number().min(0).max(120), source: z.enum(SOURCES).optional() }) }),
    h(video.watch)
  );
  r.get("/videos/:id/captions", optionalAuth, byId, h(captions.listCaptions));
  r.get("/videos/:id/captions/:captionId", optionalAuth, byCaption, h(captions.getCaption));
  r.post(
    "/videos/:id/captions",
    requireAuth,
    avatar.single("file"),
    validate({
      params: z.object({ id: objectId }),
      body: z.object({ language: z.string().regex(/^[a-z]{2,3}$/, "Use a language code such as en or hi"), label: z.string().trim().max(40).optional() }),
    }),
    h(captions.addCaption)
  );
  r.delete("/videos/:id/captions/:captionId", requireAuth, byCaption, h(captions.removeCaption));

  // Following channels. The fixed paths come before the one with an id.
  r.get("/subscriptions", requireAuth, h(subscription.listSubscriptions));
  r.get("/subscriptions/feed", requireAuth, validate({ query: z.object(paging) }), h(subscription.subscriptionFeed));
  r.get("/subscriptions/:channelId", optionalAuth, byChannel, h(subscription.getSubscription));
  r.put("/subscriptions/:channelId", requireAuth, byChannel, h(subscription.subscribe));
  r.delete("/subscriptions/:channelId", requireAuth, byChannel, h(subscription.unsubscribe));
  r.get("/videos/:id/related", optionalAuth, validate({ params: z.object({ id: objectId }), query: z.object(paging) }), h(video.listRelated));

  // Comments
  r.post("/comments/translate", requireAuth, limiter(60, 60 * 1000), validate({ body: z.object({ text: text(2000), targetLang: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/) }) }), h(comment.translateComment));
  r.get(
    "/comments/:videoId",
    optionalAuth,
    validate({ params: z.object({ videoId: objectId }), query: z.object({ sort: z.enum(["top", "newest"]).default("top"), before: z.iso.datetime().optional(), ...commentPaging }) }),
    h(comment.listComments)
  );
  r.get("/comments/:id/replies", optionalAuth, validate({ params: z.object({ id: objectId }), query: z.object(commentPaging) }), h(comment.listReplies));
  r.post(
    "/comments",
    requireAuth,
    limiter(30, 60 * 1000),
    validate({ body: z.object({ text: commentText, videoId: objectId, parentId: objectId.optional(), language: z.string().max(10).optional() }) }),
    h(comment.createComment)
  );
  r.put("/comments/:id/pin", requireAuth, byId, h(comment.pinComment));
  r.delete("/comments/:id/pin", requireAuth, byId, h(comment.unpinComment));
  r.post(
    "/comments/:id/report",
    requireAuth,
    limiter(30, 60 * 60 * 1000),
    validate({ params: z.object({ id: objectId }), body: z.object({ reason: z.enum(REPORT_REASONS), details: z.string().trim().max(1000).optional() }) }),
    h(comment.reportComment)
  );
  r.patch("/comments/:id", requireAuth, validate({ params: z.object({ id: objectId }), body: z.object({ text: commentText }) }), h(comment.editComment));
  r.delete("/comments/:id", requireAuth, byId, h(comment.deleteComment));
  r.post("/comments/:id/like", requireAuth, byId, h(comment.likeComment));
  r.post("/comments/:id/dislike", requireAuth, byId, h(comment.dislikeComment));

  // The signed-in user's library
  r.get("/reactions/liked", requireAuth, h(like.listLiked));
  r.get("/reactions/:videoId", requireAuth, byVideo, h(like.getReactionState));
  r.post("/reactions/:videoId/like", requireAuth, byVideo, h(like.toggleLike));
  r.post("/reactions/:videoId/dislike", requireAuth, byVideo, h(like.toggleDislike));

  r.get("/watch-later", requireAuth, h(later.listWatchLater));
  r.get("/watch-later/:videoId", requireAuth, byVideo, h(later.getWatchLaterState));
  r.post("/watch-later/:videoId", requireAuth, byVideo, h(later.toggleWatchLater));

  r.get("/history", requireAuth, validate({ query: z.object({ limit: z.coerce.number().int().min(1).max(48).optional() }) }), h(history.listHistory));
  r.get("/history/settings", requireAuth, h(history.getHistorySettings));
  r.put("/history/settings", requireAuth, validate({ body: z.object({ paused: z.boolean() }) }), h(history.setHistorySettings));
  r.delete("/history", requireAuth, h(history.clearHistory));
  r.post("/history/:videoId", requireAuth, byVideo, h(history.recordHistory));
  r.delete("/history/:entryId", requireAuth, validate({ params: z.object({ entryId: objectId }) }), h(history.removeHistoryEntry));

  r.get("/downloads", requireAuth, h(download.listDownloads));
  r.post("/downloads/:videoId", requireAuth, byVideo, h(download.recordDownload));

  // The fixed paths come before the ones with an id.
  const visibility = z.enum(PLAYLIST_VISIBILITY);
  r.get("/playlists", requireAuth, validate({ query: z.object({ videoId: objectId.optional() }) }), h(playlist.listPlaylists));
  r.get("/playlists/saved", requireAuth, h(playlist.listSaved));
  r.post("/playlists", requireAuth, validate({ body: z.object({ title: text(100), description: z.string().trim().max(500).optional(), visibility: visibility.optional() }) }), h(playlist.createPlaylist));
  r.get("/playlists/:id", optionalAuth, byId, h(playlist.getPlaylist));
  r.patch("/playlists/:id", requireAuth, validate({ params: z.object({ id: objectId }), body: z.object({ title: text(100).optional(), description: z.string().trim().max(500).optional(), visibility: visibility.optional() }) }), h(playlist.updatePlaylist));
  r.get("/playlists/:id/videos", optionalAuth, byId, h(playlist.listPlaylistVideos));
  r.put("/playlists/:id/order", requireAuth, validate({ params: z.object({ id: objectId }), body: z.object({ videoIds: z.array(objectId).max(500) }) }), h(playlist.reorder));
  r.put("/playlists/:id/save", requireAuth, byId, h(playlist.savePlaylist));
  r.delete("/playlists/:id/save", requireAuth, byId, h(playlist.unsavePlaylist));
  r.delete("/playlists/:id", requireAuth, byId, h(playlist.deletePlaylist));
  r.put("/playlists/:id/videos/:videoId", requireAuth, byPlaylistVideo, h(playlist.addToPlaylist));
  r.delete("/playlists/:id/videos/:videoId", requireAuth, byPlaylistVideo, h(playlist.removeFromPlaylist));

  r.post(
    "/reports/videos/:videoId",
    requireAuth,
    limiter(30, 60 * 60 * 1000),
    validate({ params: z.object({ videoId: objectId }), body: z.object({ reason: z.enum(REPORT_REASONS), details: z.string().trim().max(1000).optional() }) }),
    h(report.reportVideo)
  );

  // Creator Studio numbers and comment moderation
  r.get("/studio/analytics", requireAuth, validate({ query: z.object({ range: z.coerce.number().refine((n) => [7, 28, 90, 365].includes(n), "Choose 7, 28, 90 or 365").default(28), videoId: objectId.optional() }) }), h(creator.analytics));
  r.get("/studio/activity", requireAuth, validate({ query: z.object({ limit: z.coerce.number().int().min(1).max(30).default(10) }) }), h(creator.activity));
  r.get(
    "/studio/comments",
    requireAuth,
    validate({ query: z.object({ filter: z.enum(["all", "reported"]).default("all"), q: z.string().trim().max(100).optional(), page: z.coerce.number().int().min(1).max(500).default(1), limit: z.coerce.number().int().min(1).max(50).default(20) }) }),
    h(creator.comments)
  );
  r.post("/studio/comments/:id/dismiss-reports", requireAuth, byId, h(creator.dismissReports));

  // Notifications
  const notificationPrefs = z.object({ subscribers: z.boolean(), comments: z.boolean(), replies: z.boolean(), videos: z.boolean(), likes: z.boolean() }).partial();
  r.get(
    "/notifications",
    requireAuth,
    validate({ query: z.object({ page: z.coerce.number().int().min(1).max(500).default(1), limit: z.coerce.number().int().min(1).max(50).default(20), unread: z.enum(["true", "false"]).default("false").transform((v) => v === "true") }) }),
    h(notification.listNotifications)
  );
  r.get("/notifications/unread-count", requireAuth, h(notification.unreadCount));
  r.get("/notifications/preferences", requireAuth, h(notification.getPreferences));
  r.put("/notifications/preferences", requireAuth, validate({ body: notificationPrefs }), h(notification.updatePreferences));
  r.post("/notifications/read-all", requireAuth, h(notification.markAllRead));
  r.delete("/notifications", requireAuth, h(notification.removeAll));
  r.post("/notifications/:id/read", requireAuth, byId, h(notification.markRead));
  r.delete("/notifications/:id", requireAuth, byId, h(notification.removeNotification));

  // A channel owner's comment settings and hidden people
  r.get("/community", requireAuth, h(community.getSettings));
  r.patch("/community", requireAuth, validate({ body: z.object({ commentsOnByDefault: z.boolean() }) }), h(community.updateSettings));
  r.put("/community/hidden/:userId", requireAuth, byUser, h(community.hideUser));
  r.delete("/community/hidden/:userId", requireAuth, byUser, h(community.unhideUser));

  // Premium
  r.get("/payments/config", payment.paymentConfig);
  r.post("/payments/order", requireAuth, validate({ body: z.object({ amount }) }), h(payment.createOrder));
  r.post("/payments/upgrade", requireAuth, validate({ body: z.object({ amount, paymentId: text(100), orderId: z.string().max(100).optional(), signature: z.string().max(200).optional() }) }), h(payment.upgradePlan));

  return r;
}
