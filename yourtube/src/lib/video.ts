import { formatDistanceToNow } from "date-fns";
import { API_URL, assetUrl } from "./config";
import type { Video } from "@/types";

/** The adaptive stream of a processed video. */
export const streamSrc = (video: Video) => assetUrl(video.playback?.hls);

/** Playable address of a video without a stream: an older uploaded file or an external URL. */
export const videoSrc = (video: Video) =>
  video.filepath
    ? `${API_URL}/${video.filepath.replace(/\\/g, "/")}`
    : (video.videoUrl || "").replace(/"/g, "").trim();

export const videoTitle = (video: Video) => video.videotitle || video.title || "Untitled Video";
export const publishedDate = (video: Video) => video.publishedAt ?? video.createdAt;
export const channelName = (video: Video) => video.videochanel || video.channel?.name || "Unknown channel";
export const viewCount = (video: Video) =>
  `${(video.views ?? 0).toLocaleString()} ${video.views === 1 ? "view" : "views"}`;
export const timeAgo = (date?: string) =>
  date ? `${formatDistanceToNow(new Date(date))} ago` : "just now";

export function formatDuration(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
