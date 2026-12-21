import { ListVideo, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import RequireAuth from "@/components/RequireAuth";
import { EmptyState, ErrorState, Spinner } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import api, { errorMessage } from "@/lib/axiosinstance";
import { useApi } from "@/lib/useApi";
import { useSubmit } from "@/lib/useSubmit";
import type { Playlist } from "@/types";

function Playlists() {
  const { data, error, loading, reload, setData } = useApi<Playlist[]>("/playlists");
  const [title, setTitle] = useState("");

  const create = useSubmit(async () => {
    const { data: created } = await api.post<Playlist>("/playlists", { title: title.trim() });
    setData((lists) => [created, ...lists]);
    setTitle("");
  });

  const remove = async (playlist: Playlist) => {
    if (!window.confirm(`Delete the playlist "${playlist.title}"? The videos themselves are kept.`)) return;
    try {
      await api.delete(`/playlists/${playlist._id}`);
      setData((lists) => lists.filter((p) => p._id !== playlist._id));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (loading) return <Spinner />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  return (
    <div className="space-y-4">
      <form onSubmit={create.submit} className="flex max-w-md gap-2">
        <Input aria-label="New playlist name" placeholder="New playlist name" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} />
        <Button type="submit" disabled={create.busy || !title.trim()}>Create</Button>
      </form>
      {create.error && <p role="alert" className="text-sm text-red-500">{create.error}</p>}
      {!data?.length ? (
        <EmptyState icon={ListVideo} title="No playlists yet" text="Create one here, or use Add to playlist on any video." />
      ) : (
        <ul className="divide-y rounded-lg border">
          {data.map((playlist) => (
            <li key={playlist._id} className="flex items-center gap-3 p-3">
              <ListVideo className="h-6 w-6 shrink-0 text-muted-foreground" />
              <Link href={`/playlists/${playlist._id}`} className="min-w-0 flex-1">
                <span className="block truncate font-medium">{playlist.title}</span>
                <span className="text-sm text-muted-foreground">
                  {playlist.count} {playlist.count === 1 ? "video" : "videos"}
                </span>
              </Link>
              <Button variant="ghost" size="icon" aria-label={`Delete ${playlist.title}`} onClick={() => remove(playlist)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Page() {
  return (
    <div className="max-w-4xl p-4 md:p-6">
      <h1 className="mb-6 text-2xl font-bold">Playlists</h1>
      <RequireAuth>{() => <Playlists />}</RequireAuth>
    </div>
  );
}
