import Link from "next/link";
import { useState } from "react";
import { channelName, formatDuration, timeAgo, videoSrc, videoTitle, viewCount } from "@/lib/video";
import type { Video } from "@/types";
import { Avatar, AvatarFallback } from "./ui/avatar";

export function Thumbnail({ video, className = "" }: { video: Video; className?: string }) {
  const [duration, setDuration] = useState("");
  const src = videoSrc(video);

  return (
    <Link href={`/watch/${video._id}`} className={`relative block aspect-video overflow-hidden rounded-lg bg-muted ${className}`}>
      {src ? (
        <video
          // The time fragment makes browsers show a frame instead of a blank box.
          src={`${src}#t=0.1`}
          muted
          playsInline
          preload="metadata"
          aria-label={videoTitle(video)}
          onLoadedMetadata={(e) => setDuration(formatDuration(e.currentTarget.duration))}
          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
        />
      ) : (
        <span className="flex h-full items-center justify-center text-sm text-muted-foreground">No preview</span>
      )}
      {duration && (
        <span className="absolute bottom-1.5 right-1.5 rounded bg-black/80 px-1 text-xs text-white">{duration}</span>
      )}
    </Link>
  );
}

export function ChannelLink({ video, className }: { video: Video; className?: string }) {
  return video.uploader ? (
    <Link href={`/channel/${video.uploader}`} className={`hover:text-foreground ${className ?? ""}`}>
      {channelName(video)}
    </Link>
  ) : (
    <span className={className}>{channelName(video)}</span>
  );
}

export default function VideoCard({ video }: { video: Video }) {
  return (
    <article className="group space-y-3">
      <Thumbnail video={video} />
      <div className="flex gap-3">
        <Avatar className="h-9 w-9 shrink-0">
          <AvatarFallback>{channelName(video).charAt(0).toUpperCase()}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1 text-sm text-muted-foreground">
          <h3 className="line-clamp-2 font-medium text-foreground">
            <Link href={`/watch/${video._id}`}>{videoTitle(video)}</Link>
          </h3>
          <ChannelLink video={video} className="mt-1 block truncate" />
          <p>
            {viewCount(video)} • {timeAgo(video.createdAt)}
          </p>
        </div>
      </div>
    </article>
  );
}
