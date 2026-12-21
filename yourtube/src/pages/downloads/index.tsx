import { Download } from "lucide-react";
import RequireAuth from "@/components/RequireAuth";
import { EmptyState, ErrorState, SkeletonGrid } from "@/components/states";
import VideoCard from "@/components/videocard";
import { useApi } from "@/lib/useApi";
import type { Video } from "@/types";

function Downloads() {
  const { data, error, loading, reload } = useApi<Video[]>("/downloads");

  if (loading) return <SkeletonGrid />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data?.length) return <EmptyState icon={Download} title="No downloads yet" text="Videos you download will appear here." />;

  return (
    <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
      {data.map((video) => (
        <VideoCard key={video._id} video={video} />
      ))}
    </div>
  );
}

export default function Page() {
  return (
    <div className="p-4 md:p-6">
      <h1 className="mb-1 text-2xl font-bold">My downloads</h1>
      <p className="mb-6 text-sm text-muted-foreground">Videos you have downloaded.</p>
      <RequireAuth>{() => <Downloads />}</RequireAuth>
    </div>
  );
}
