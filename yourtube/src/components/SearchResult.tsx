import { Search } from "lucide-react";
import { EmptyState } from "./states";
import VideoFeed from "./VideoFeed";

export default function SearchResult({ query }: { query: string }) {
  if (!query) return <EmptyState icon={Search} title="Search YourTube" text="Enter a search term to find videos." />;

  return (
    <VideoFeed
      url={`/videos?q=${encodeURIComponent(query)}`}
      layout="rows"
      emptyIcon={Search}
      emptyTitle="No results found"
      emptyText="Try different keywords."
      summary={(total) => (
        <p className="text-sm text-muted-foreground">
          {total} {total === 1 ? "result" : "results"}
        </p>
      )}
    />
  );
}
