import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { assetUrl } from "@/lib/config";
import { channelName, formatDuration, publishedDate, timeAgo, videoSrc, videoTitle, viewCount } from "@/lib/video";
import type { Video } from "@/types";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import VerifiedBadge from "./VerifiedBadge";
import VideoMenu from "./VideoMenu";

/** True once the element has come close to the screen. */
function useNearScreen<T extends Element>() {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setNear(true);
        observer.disconnect();
      },
      { rootMargin: "300px" }
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  return { ref, near };
}

export function Thumbnail({ video, className = "", progress, href }: { video: Video; className?: string; progress?: number; href?: string }) {
  const { ref, near } = useNearScreen<HTMLAnchorElement>();
  const [measured, setMeasured] = useState<number>();
  // Processed videos have a picture; older ones show a frame of the file itself.
  const picture = assetUrl(video.thumbnail);
  const src = video.playback ? "" : videoSrc(video);
  const length = video.duration ?? measured;
  const duration = length ? formatDuration(length) : "";

  return (
    <Link ref={ref} href={href ?? `/watch/${video._id}`} className={`relative block aspect-video overflow-hidden rounded-lg bg-muted ${className}`}>
      {picture ? (
        <img src={picture} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105" />
      ) : !src ? (
        <span className="flex h-full items-center justify-center text-sm text-muted-foreground">No preview</span>
      ) : (
        near && (
          <video
            // The time fragment makes browsers show a frame instead of a blank box.
            src={`${src}#t=0.1`}
            muted
            playsInline
            preload="metadata"
            aria-label={videoTitle(video)}
            onLoadedMetadata={(e) => setMeasured(e.currentTarget.duration)}
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
          />
        )
      )}
      {duration && (
        <span className="absolute bottom-1.5 right-1.5 rounded bg-black/80 px-1 text-xs text-white">{duration}</span>
      )}
      {progress !== undefined && (
        <span
          role="progressbar"
          aria-label="Watched"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          className="absolute inset-x-0 bottom-0 h-1 bg-white/40"
        >
          <span className="block h-full bg-red-600" style={{ width: `${Math.round(progress * 100)}%` }} />
        </span>
      )}
    </Link>
  );
}

export function ChannelLink({ video, className = "" }: { video: Video; className?: string }) {
  const content = (
    <>
      <span className="truncate">{channelName(video)}</span>
      {video.channel?.verified && <VerifiedBadge />}
    </>
  );
  const classes = `flex min-w-0 items-center gap-1 ${className}`;
  return video.uploader ? (
    <Link href={`/channel/${video.uploader}`} className={`hover:text-foreground ${classes}`}>
      {content}
    </Link>
  ) : (
    <span className={classes}>{content}</span>
  );
}

export function ChannelAvatar({ video }: { video: Video }) {
  return (
    <Avatar className="h-9 w-9 shrink-0">
      <AvatarImage src={assetUrl(video.channel?.image)} alt="" />
      <AvatarFallback>{channelName(video).charAt(0).toUpperCase()}</AvatarFallback>
    </Avatar>
  );
}

export default function VideoCard({ video, progress }: { video: Video; progress?: number }) {
  const avatar = <ChannelAvatar video={video} />;
  return (
    <article className="group min-w-0 space-y-3">
      <Thumbnail video={video} progress={progress} />
      <div className="flex gap-3">
        {video.uploader ? (
          <Link href={`/channel/${video.uploader}`} aria-label={`Open ${channelName(video)}`} className="self-start">
            {avatar}
          </Link>
        ) : (
          avatar
        )}
        <div className="min-w-0 flex-1 text-sm text-muted-foreground">
          <h3 className="line-clamp-2 font-medium text-foreground">
            <Link href={`/watch/${video._id}`}>{videoTitle(video)}</Link>
          </h3>
          <ChannelLink video={video} className="mt-1" />
          <p>
            {viewCount(video)} • {timeAgo(publishedDate(video))}
          </p>
          {video.reasons?.[0] && <p className="mt-0.5 text-xs italic">{video.reasons[0]}</p>}
        </div>
        <VideoMenu video={video} />
      </div>
    </article>
  );
}
