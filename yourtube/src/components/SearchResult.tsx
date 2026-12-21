import { Search } from "lucide-react";
import { useApi } from "@/lib/useApi";
import type { Video } from "@/types";
import { EmptyState, ErrorState, Spinner } from "./states";
import VideoRow from "./VideoRow";

export default function SearchResult({ query }: { query: string }) {
  const { data, error, loading, reload } = useApi<Video[]>(
    query ? `/videos?q=${encodeURIComponent(query)}` : null
  );

  if (!query) return <EmptyState icon={Search} title="Search YourTube" text="Enter a search term to find videos." />;
  if (loading) return <Spinner label="Searching" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data?.length) return <EmptyState icon={Search} title="No results found" text="Try different keywords." />;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {data.length} {data.length === 1 ? "result" : "results"}
      </p>
      {data.map((video) => (
        <VideoRow key={video._id} video={video} />
      ))}
    </div>
  );
}
