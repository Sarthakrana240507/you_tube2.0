import { ArrowDown, ArrowUp, Bookmark, BookmarkCheck, ListVideo, Pencil, Play, Share2, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useState } from "react";
import { toast } from "sonner";
import PlaylistEditDialog from "@/components/PlaylistEditDialog";
import { VISIBILITY_LABELS } from "@/components/PlaylistCard";
import { SharePlaylistDialog } from "@/components/ShareDialog";
import { EmptyState, ErrorState, Spinner } from "@/components/states";
import { Button } from "@/components/ui/button";
import VerifiedBadge from "@/components/VerifiedBadge";
import VideoRow from "@/components/VideoRow";
import api, { errorMessage } from "@/lib/axiosinstance";
import { useAuth } from "@/lib/AuthContext";
import { useApi } from "@/lib/useApi";
import { timeAgo } from "@/lib/video";
import type { LibraryEntry, PlaylistDetail } from "@/types";

function PlaylistView({ id }: { id: string }) {
  const router = useRouter();
  const { user } = useAuth();
  const path = `/playlists/${encodeURIComponent(id)}`;
  const info = useApi<PlaylistDetail>(path);
  const videos = useApi<LibraryEntry[]>(`${path}/videos`);
  const [dialog, setDialog] = useState<"edit" | "share" | null>(null);

  if (info.loading || videos.loading) return <Spinner />;
  if (info.error || !info.data || videos.error || !videos.data) {
    return (
      <>
        <ErrorState message={info.error ?? videos.error ?? "Playlist not found"} onRetry={() => { info.reload(); videos.reload(); }} />
        {!user && (
          <p className="text-center">
            <Link href={`/login?next=${encodeURIComponent(router.asPath)}`} className="text-sm underline">Sign in</Link>
          </p>
        )}
      </>
    );
  }

  const playlist = info.data;
  const entries = videos.data;
  const first = entries[0]?.videoid._id;

  const remove = async (entry: LibraryEntry) => {
    try {
      await api.delete(`${path}/videos/${entry.videoid._id}`);
      videos.setData((rows) => rows.filter((row) => row._id !== entry._id));
      info.setData((p) => ({ ...p, count: Math.max(0, p.count - 1) }));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const move = async (index: number, by: -1 | 1) => {
    const target = index + by;
    if (target < 0 || target >= entries.length) return;
    const next = [...entries];
    [next[index], next[target]] = [next[target], next[index]];
    videos.setData(() => next);
    try {
      await api.put(`${path}/order`, { videoIds: next.map((entry) => entry.videoid._id) });
    } catch (err) {
      toast.error(errorMessage(err));
      videos.reload();
    }
  };

  const deletePlaylist = async () => {
    if (!window.confirm(`Delete the playlist "${playlist.title}"? The videos themselves are kept.`)) return;
    try {
      await api.delete(path);
      await router.push("/playlists");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const toggleSaved = async () => {
    if (!user) {
      toast.info("Sign in to save playlists");
      return;
    }
    try {
      await (playlist.saved ? api.delete(`${path}/save`) : api.put(`${path}/save`));
      info.setData((p) => ({ ...p, saved: !p.saved }));
      toast.success(playlist.saved ? "Removed from your saved playlists" : "Saved to your library");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="break-words text-2xl font-bold">{playlist.title}</h1>
        <p className="text-sm text-muted-foreground">
          {playlist.owner && (
            <>
              <Link href={`/channel/${playlist.owner._id}`} className="font-medium text-foreground hover:underline">{playlist.owner.name}</Link>
              {playlist.owner.verified && <> <VerifiedBadge /></>}
              {" • "}
            </>
          )}
          {playlist.count} {playlist.count === 1 ? "video" : "videos"} • {VISIBILITY_LABELS[playlist.visibility]}
          {playlist.updatedAt ? ` • updated ${timeAgo(playlist.updatedAt)}` : ""}
        </p>
        {playlist.description && <p className="whitespace-pre-wrap text-sm">{playlist.description}</p>}
        <div className="flex flex-wrap gap-2">
          {first && (
            <Button asChild>
              <Link href={`/watch/${first}?list=${playlist._id}`}><Play className="h-4 w-4" /> Play all</Link>
            </Button>
          )}
          <Button variant="secondary" onClick={() => setDialog("share")}><Share2 className="h-4 w-4" /> Share</Button>
          {playlist.isOwner ? (
            <>
              <Button variant="secondary" onClick={() => setDialog("edit")}><Pencil className="h-4 w-4" /> Edit</Button>
              <Button variant="outline" onClick={deletePlaylist}><Trash2 className="h-4 w-4" /> Delete playlist</Button>
            </>
          ) : (
            <Button variant={playlist.saved ? "default" : "secondary"} aria-pressed={playlist.saved} onClick={toggleSaved}>
              {playlist.saved ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />} {playlist.saved ? "Saved" : "Save"}
            </Button>
          )}
        </div>
      </header>

      {entries.length === 0 ? (
        <EmptyState icon={ListVideo} title="This playlist is empty" text={playlist.isOwner ? "Use Add to playlist on any video." : "Nothing to watch here yet."} />
      ) : (
        <ol className="space-y-4">
          {entries.map((entry, index) => (
            <li key={entry._id} className="flex items-start gap-2">
              <span className="w-6 shrink-0 pt-2 text-center text-sm text-muted-foreground">{index + 1}</span>
              <div className="min-w-0 flex-1">
                <VideoRow video={entry.videoid} href={`/watch/${entry.videoid._id}?list=${playlist._id}`} />
              </div>
              {playlist.isOwner && (
                <div className="flex shrink-0 flex-col">
                  <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={`Move ${entry.videoid.videotitle ?? entry.videoid.title} up`} disabled={index === 0} onClick={() => move(index, -1)}>
                    <ArrowUp className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={`Move ${entry.videoid.videotitle ?? entry.videoid.title} down`} disabled={index === entries.length - 1} onClick={() => move(index, 1)}>
                    <ArrowDown className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7" aria-label={`Remove ${entry.videoid.videotitle ?? entry.videoid.title} from playlist`} onClick={() => remove(entry)}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}

      {dialog === "share" && <SharePlaylistDialog playlist={playlist} onClose={() => setDialog(null)} />}
      {dialog === "edit" && <PlaylistEditDialog playlist={playlist} onSaved={(changes) => info.setData((p) => ({ ...p, ...changes }))} onClose={() => setDialog(null)} />}
    </div>
  );
}

export default function Page() {
  const { query } = useRouter();
  const { ready, user } = useAuth();
  return (
    <div className="max-w-4xl p-4 md:p-6">
      {typeof query.id === "string" && ready ? <PlaylistView key={`${query.id}-${user?._id ?? ""}`} id={query.id} /> : <Spinner />}
    </div>
  );
}
