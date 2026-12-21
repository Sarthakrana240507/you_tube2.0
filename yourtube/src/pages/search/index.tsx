import { useRouter } from "next/router";
import SearchResult from "@/components/SearchResult";
import { Spinner } from "@/components/states";

export default function SearchPage() {
  const router = useRouter();
  if (!router.isReady) return <Spinner />;
  const query = typeof router.query.q === "string" ? router.query.q.trim().slice(0, 100) : "";

  return (
    <div className="max-w-6xl p-4 md:p-6">
      {query && <h1 className="mb-2 text-xl font-medium">Search results for &quot;{query}&quot;</h1>}
      <SearchResult query={query} />
    </div>
  );
}
