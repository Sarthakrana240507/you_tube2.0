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
import { REPORT_REASONS } from "../models/Report.js";
import { CATEGORIES } from "../utils/categories.js";

const text = (max) => z.string().trim().min(1, "Required").max(max);
const byId = validate({ params: z.object({ id: objectId }) });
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
const byPlaylistVideo = validate({ params: z.object({ id: objectId, videoId: objectId }) });

const avatar = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });

export function createRouter({ config, upload, verifyGoogleToken }) {
  const r = Router();

  r.use("/auth", createAuthRouter(config, { verifyGoogleToken }));

  // Users. "me" routes come first so that it is not read as an id.
  r.get("/users/me", requireAuth, user.getMe);
  r.patch("/users/me", requireAuth, validate({ body: profile }), h(user.updateMe));
  r.post("/users/me/avatar", requireAuth, avatar.single("image"), h(user.uploadAvatar));
  r.get("/users/:id", byId, h(user.getPublicProfile));
  r.patch("/users/:id/role", requireAuth, requireRole("admin"), validate({ params: z.object({ id: objectId }), body: z.object({ role: z.enum(["user", "admin"]) }) }), h(user.setRole));

  r.patch("/users/:id/verified", requireAuth, requireRole("admin"), validate({ params: z.object({ id: objectId }), body: z.object({ verified: z.boolean() }) }), h(user.setVerified));

  // Videos
  r.get("/videos", optionalAuth, validate({ query: feedQuery }), h(video.listVideos));
  r.post(
    "/videos",
    requireAuth,
    video.requireChannel,
    upload.single("file"),
    (req, res, next) => next(req.file ? undefined : new ApiError(400, "Choose a video file to upload")),
    validate({
      body: z.object({
        videotitle: text(150),
        description: z.string().trim().max(5000).optional(),
        category: z.enum(CATEGORIES).default("other"),
        duration: z.coerce.number().min(0).max(24 * 60 * 60).optional(),
      }),
    }),
    h(video.uploadVideo),
    video.discardUpload
  );
  r.post("/videos/external", requireAuth, requireRole("admin"), validate({ body: z.object({ title: text(150), videoUrl: z.url({ protocol: /^https?$/ }) }) }), h(video.addExternalVideo));
  r.get("/videos/:id", byId, h(video.getVideo));
  r.post("/videos/:id/view", byId, h(video.addView));
  r.get("/videos/:id/related", validate({ params: z.object({ id: objectId }), query: z.object(paging) }), h(video.listRelated));

  // Comments
  r.post("/comments/translate", requireAuth, limiter(60, 60 * 1000), validate({ body: z.object({ text: text(2000), targetLang: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/) }) }), h(comment.translateComment));
  r.get("/comments/:videoId", byVideo, h(comment.listComments));
  r.post("/comments", requireAuth, validate({ body: z.object({ text: commentText, videoId: objectId, language: z.string().max(10).optional() }) }), h(comment.createComment));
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
  r.post("/history/:videoId", requireAuth, byVideo, h(history.recordHistory));
  r.delete("/history/:entryId", requireAuth, validate({ params: z.object({ entryId: objectId }) }), h(history.removeHistoryEntry));

  r.get("/downloads", requireAuth, h(download.listDownloads));
  r.post("/downloads/:videoId", requireAuth, byVideo, h(download.recordDownload));

  r.get("/playlists", requireAuth, validate({ query: z.object({ videoId: objectId.optional() }) }), h(playlist.listPlaylists));
  r.post("/playlists", requireAuth, validate({ body: z.object({ title: text(100) }) }), h(playlist.createPlaylist));
  r.get("/playlists/:id", requireAuth, byId, h(playlist.getPlaylist));
  r.get("/playlists/:id/videos", requireAuth, byId, h(playlist.listPlaylistVideos));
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

  // Premium
  r.get("/payments/config", payment.paymentConfig);
  r.post("/payments/order", requireAuth, validate({ body: z.object({ amount }) }), h(payment.createOrder));
  r.post("/payments/upgrade", requireAuth, validate({ body: z.object({ amount, paymentId: text(100), orderId: z.string().max(100).optional(), signature: z.string().max(200).optional() }) }), h(payment.upgradePlan));

  return r;
}
