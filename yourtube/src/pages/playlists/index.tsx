import { ListVideo, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import PlaylistCard, { VISIBILITY_LABELS } from "@/components/PlaylistCard";
import RequireAuth from "@/components/RequireAuth";
import { EmptyState, ErrorState, Spinner } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import api, { errorMessage } from "@/lib/axiosinstance";
import { useApi } from "@/lib/useApi";
import { useSubmit } from "@/lib/useSubmit";
import type { Playlist, PlaylistVisibility } from "@/types";

function Created() {
  const { data, error, loading, reload, setData } = useApi<Playlist[]>("/playlists");
  const [title, setTitle] = useState("");
  const [visibility, setVisibility] = useState<PlaylistVisibility>("private");

  const create = useSubmit(async () => {
    const { data: created } = await api.post<Playlist>("/playlists", { title: title.trim(), visibility });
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
      <form onSubmit={create.submit} className="flex max-w-xl flex-wrap gap-2">
        <Input aria-label="New playlist name" placeholder="New playlist name" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} className="min-w-48 flex-1" />
        <select aria-label="Who can see it" value={visibility} onChange={(e) => setVisibility(e.target.value as PlaylistVisibility)} className="rounded-md border bg-background px-2 text-sm">
          {Object.entries(VISIBILITY_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <Button type="submit" disabled={create.busy || !title.trim()}>Create</Button>
      </form>
      {create.error && <p role="alert" className="text-sm text-red-500">{create.error}</p>}
      {!data?.length ? (
        <EmptyState icon={ListVideo} title="No playlists yet" text="Create one here, or use Add to playlist on any video." />
      ) : (
        <ul className="divide-y rounded-lg border">
          {data.map((playlist) => (
            <PlaylistCard
              key={playlist._id}
              playlist={playlist}
              showVisibility
              action={
                <Button variant="ghost" size="icon" aria-label={`Delete ${playlist.title}`} onClick={() => remove(playlist)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              }
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function Saved() {
  const { data, error, loading, reload, setData } = useApi<Playlist[]>("/playlists/saved");

  const unsave = async (playlist: Playlist) => {
    try {
      await api.delete(`/playlists/${playlist._id}/save`);
      setData((lists) => lists.filter((p) => p._id !== playlist._id));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (loading) return <Spinner />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data?.length) return <EmptyState icon={ListVideo} title="No saved playlists" text="Open someone's public playlist and choose Save to keep it here." />;
  return (
    <ul className="divide-y rounded-lg border">
      {data.map((playlist) => (
        <PlaylistCard key={playlist._id} playlist={playlist} action={<Button variant="secondary" size="sm" aria-label={`Remove ${playlist.title} from saved`} onClick={() => unsave(playlist)}>Remove</Button>} />
      ))}
    </ul>
  );
}

function Playlists() {
  const [tab, setTab] = useState<"created" | "saved">("created");
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Playlists" className="flex gap-1">
        {([["created", "Your playlists"], ["saved", "Saved playlists"]] as const).map(([id, label]) => (
          <Button key={id} role="tab" aria-selected={tab === id} size="sm" variant={tab === id ? "default" : "secondary"} onClick={() => setTab(id)}>{label}</Button>
        ))}
      </div>
      {tab === "created" ? <Created /> : <Saved />}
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
