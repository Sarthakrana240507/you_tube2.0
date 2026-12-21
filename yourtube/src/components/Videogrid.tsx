import { Film } from "lucide-react";
import { useApi } from "@/lib/useApi";
import type { Video } from "@/types";
import { EmptyState, ErrorState, SkeletonGrid } from "./states";
import VideoCard from "./videocard";

export default function Videogrid({ url = "/videos", emptyText }: { url?: string | null; emptyText?: string }) {
  const { data, error, loading, reload } = useApi<Video[]>(url);

  if (loading) return <SkeletonGrid />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data?.length) return <EmptyState icon={Film} title="No videos yet" text={emptyText} />;

  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {data.map((video) => (
        <VideoCard key={video._id} video={video} />
      ))}
    </div>
  );
}
