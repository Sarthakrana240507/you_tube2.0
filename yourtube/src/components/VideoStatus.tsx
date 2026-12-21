import { assetUrl } from "@/lib/config";
import type { Video } from "@/types";

export const isProcessing = (video?: Video) => ["uploading", "queued", "processing"].includes(video?.processing?.state ?? "");

/** Where a video is between upload and being watchable, in the creator's words. */
export function statusLabel(video: Video) {
  const state = video.processing?.state;
  if (state === "uploading") return "Upload not finished";
  if (state === "queued") return "Waiting to be processed";
  if (state === "processing") {
    const progress = video.processing?.progress; // the cloud store does not report one
    return progress === undefined ? "Processing" : `Processing ${progress}%`;
  }
  if (state === "failed") return "Processing failed";
  if (video.status === "draft") return "Draft";
  if (video.status === "scheduled" && video.publishAt && new Date(video.publishAt) > new Date()) {
    return `Scheduled for ${new Date(video.publishAt).toLocaleString()}`;
  }
  return { public: "Public", unlisted: "Unlisted", private: "Private" }[video.visibility ?? "public"];
}

export function StudioThumbnail({ video, className = "" }: { video: Video; className?: string }) {
  const picture = assetUrl(video.thumbnail);
  return (
    <div className={`aspect-video overflow-hidden rounded-lg bg-muted ${className}`}>
      {picture && (
        <img src={picture} alt="" className="h-full w-full object-cover" />
      )}
    </div>
  );
}
