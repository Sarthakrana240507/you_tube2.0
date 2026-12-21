import { Film, type LucideIcon } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { useFeed } from "@/lib/useFeed";
import { EmptyState, ErrorState, SkeletonGrid, Spinner } from "./states";
import { Button } from "./ui/button";
import VideoCard from "./videocard";
import VideoMenu from "./VideoMenu";
import VideoRow from "./VideoRow";

interface Props {
  url: string | null;
  layout?: "grid" | "rows";
  emptyIcon?: LucideIcon;
  emptyTitle?: string;
  emptyText?: string;
  /** Videos already shown elsewhere on the page. */
  excludeIds?: string[];
  /** Shown above the list, with the number of matches. */
  summary?: (total: number) => ReactNode;
}

/** A video list that loads the next page as the end comes into view. */
export default function VideoFeed({ url, layout = "grid", emptyIcon = Film, emptyTitle = "No videos yet", emptyText, excludeIds, summary }: Props) {
  const feed = useFeed(url);
  const sentinel = useRef<HTMLDivElement>(null);
  const { loadMore, hasMore, moreError, loadingMore } = feed;
  const count = feed.items.length;

  useEffect(() => {
    const element = sentinel.current;
    if (!element || !hasMore || moreError) return;
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && loadMore(), { rootMargin: "600px" });
    observer.observe(element);
    return () => observer.disconnect();
    // count: observe again after a page arrives, in case the end is still visible.
  }, [loadMore, hasMore, moreError, count]);

  if (feed.loading) return layout === "grid" ? <SkeletonGrid /> : <Spinner label="Loading videos" />;
  if (feed.error) return <ErrorState message={feed.error} onRetry={feed.reload} />;
  if (!count) return <EmptyState icon={emptyIcon} title={emptyTitle} text={emptyText} />;

  const hidden = new Set(excludeIds);
  const videos = feed.items.filter((video) => !hidden.has(video._id));

  return (
    <div className="space-y-4">
      {summary?.(feed.total)}
      <div className={layout === "grid" ? "grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4" : "space-y-4"}>
        {videos.map((video) =>
          layout === "grid" ? (
            <VideoCard key={video._id} video={video} />
          ) : (
            <VideoRow key={video._id} video={video} action={<VideoMenu video={video} />} />
          )
        )}
      </div>
      {hasMore && (
        <div ref={sentinel} className="flex flex-col items-center gap-2 py-4">
          {moreError && <p role="alert" className="text-sm text-red-500">{moreError}</p>}
          {loadingMore ? (
            <Spinner label="Loading more videos" />
          ) : (
            <Button variant="outline" onClick={loadMore}>
              {moreError ? "Try again" : "Load more"}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
