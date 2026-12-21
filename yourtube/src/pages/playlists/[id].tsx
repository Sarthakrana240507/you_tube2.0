import { ListVideo } from "lucide-react";
import { useRouter } from "next/router";
import LibraryList from "@/components/LibraryList";
import RequireAuth from "@/components/RequireAuth";
import { ErrorState, Spinner } from "@/components/states";
import api from "@/lib/axiosinstance";
import { useApi } from "@/lib/useApi";

function PlaylistView({ id }: { id: string }) {
  const path = `/playlists/${encodeURIComponent(id)}`;
  const { data, error, loading, reload } = useApi<{ title: string }>(path);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorState message={error ?? "Playlist not found"} onRetry={reload} />;

  return (
    <>
      <h1 className="mb-6 break-words text-2xl font-bold">{data.title}</h1>
      <LibraryList
        url={`${path}/videos`}
        icon={ListVideo}
        emptyTitle="This playlist is empty"
        emptyText="Use Add to playlist on any video."
        addedLabel="Added"
        removeLabel="Remove from playlist"
        remove={(entry) => api.delete(`${path}/videos/${entry.videoid._id}`)}
      />
    </>
  );
}

export default function Page() {
  const { query } = useRouter();
  return (
    <div className="max-w-4xl p-4 md:p-6">
      <RequireAuth>{() => (typeof query.id === "string" ? <PlaylistView key={query.id} id={query.id} /> : <Spinner />)}</RequireAuth>
    </div>
  );
}
