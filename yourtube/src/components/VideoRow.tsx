import Link from "next/link";
import type { ReactNode } from "react";
import { publishedDate, timeAgo, videoTitle, viewCount } from "@/lib/video";
import type { Video } from "@/types";
import { ChannelLink, Thumbnail } from "./videocard";

interface Props {
  video: Video;
  compact?: boolean;
  note?: string;
  action?: ReactNode;
  /** Where the video opens, when not the plain watch page (a playlist adds its own). */
  href?: string;
}

export default function VideoRow({ video, compact, note, action, href }: Props) {
  return (
    <article className="group flex gap-3">
      <Thumbnail video={video} href={href} className={compact ? "w-40 shrink-0 self-start xl:w-28 2xl:w-40" : "w-40 shrink-0 self-start sm:w-64"} />
      <div className="min-w-0 flex-1 text-xs text-muted-foreground sm:text-sm">
        <h3 className="line-clamp-2 text-sm font-medium text-foreground">
          <Link href={href ?? `/watch/${video._id}`}>{videoTitle(video)}</Link>
        </h3>
        <ChannelLink video={video} className="mt-1" />
        <p>
          {viewCount(video)} • {timeAgo(publishedDate(video))}
        </p>
        {!compact && video.description && <p className="mt-2 hidden line-clamp-2 sm:block">{video.description}</p>}
        {note && <p className="mt-1 text-xs">{note}</p>}
      </div>
      {action}
    </article>
  );
}
