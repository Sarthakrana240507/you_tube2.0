import { useRouter } from "next/router";
import CategoryBar, { type Chip } from "@/components/CategoryBar";
import { Spinner } from "@/components/states";
import VideoCard from "@/components/videocard";
import VideoFeed from "@/components/VideoFeed";
import { useAuth } from "@/lib/AuthContext";
import { CATEGORIES } from "@/lib/categories";
import { useApi } from "@/lib/useApi";
import type { LibraryEntry, User } from "@/types";

const FEEDS = [
  { id: "trending", label: "Trending" },
  { id: "popular", label: "Popular" },
  { id: "recent", label: "Recently uploaded" },
];

function Home({ user, choice }: { user: User | null; choice: string }) {
  const personal = !choice && Boolean(user);
  const history = useApi<LibraryEntry[]>(personal ? "/history?limit=12" : null);
  const entries = history.data ?? [];
  // Stopped part way: not at the very start and not near the end.
  const progressOf = (entry: LibraryEntry) => {
    const length = entry.videoid.duration ?? 0;
    const at = entry.position ?? 0;
    return length > 0 && at >= 5 && at < Math.max(length - 10, length * 0.95) ? at / length : undefined;
  };
  const unfinished = entries.filter((entry) => progressOf(entry) !== undefined).slice(0, 4);
  const recent = entries.filter((entry) => !unfinished.includes(entry)).slice(0, 4);
  const watched = entries.map((entry) => entry.videoid);

  const category = CATEGORIES.find((c) => c.value === choice);
  const sort = FEEDS.find((f) => f.id === choice)?.id ?? (user ? "recommended" : "recent");
  const url = category ? `/videos?category=${category.value}` : `/videos?sort=${sort}`;
  // The personalised list waits for Recently watched, so that videos are not shown twice.
  const waiting = personal && history.loading;

  return (
    <div className="space-y-8 px-4 pb-6 md:px-6">
      {personal && unfinished.length > 0 && (
        <section aria-labelledby="continue-heading">
          <h2 id="continue-heading" className="mb-3 text-lg font-semibold">Continue watching</h2>
          <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {unfinished.map((entry) => (
              <VideoCard key={entry._id} video={entry.videoid} progress={progressOf(entry)} />
            ))}
          </div>
        </section>
      )}
      {personal && recent.length > 0 && (
        <section aria-labelledby="recent-heading">
          <h2 id="recent-heading" className="mb-3 text-lg font-semibold">Recently watched</h2>
          <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {recent.map((entry) => (
              <VideoCard key={entry._id} video={entry.videoid} />
            ))}
          </div>
        </section>
      )}
      <VideoFeed
        // A new account gets its own list.
        key={user?._id ?? "guest"}
        url={waiting ? null : url}
        excludeIds={personal ? watched.map((video) => video._id) : undefined}
        emptyTitle={category ? `No ${category.label.toLowerCase()} videos yet` : "No videos yet"}
        emptyText={category ? "Videos uploaded in this category will appear here." : "Create a channel and upload the first video."}
      />
    </div>
  );
}

export default function HomePage() {
  const router = useRouter();
  const { user, ready } = useAuth();
  if (!router.isReady || !ready) return <Spinner />;

  const { category, feed } = router.query;
  const choice = typeof category === "string" ? category : typeof feed === "string" ? feed : "";

  const chips: Chip[] = [
    { id: "", label: user ? "For you" : "All" },
    // Visitors already see the newest videos under "All".
    ...FEEDS.filter((f) => user || f.id !== "recent"),
    ...CATEGORIES.map((c) => ({ id: c.value, label: c.label })),
  ];

  const select = (id: string) => {
    const query = !id ? {} : FEEDS.some((f) => f.id === id) ? { feed: id } : { category: id };
    router.push({ pathname: "/", query }, undefined, { shallow: true });
  };

  return (
    <div>
      <h1 className="sr-only">Home</h1>
      <CategoryBar chips={chips} active={choice} onSelect={select} />
      <Home user={user} choice={choice} />
    </div>
  );
}
