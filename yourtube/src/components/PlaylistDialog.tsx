import { toast } from "sonner";
import { useState } from "react";
import api, { errorMessage } from "@/lib/axiosinstance";
import { useApi } from "@/lib/useApi";
import { useSubmit } from "@/lib/useSubmit";
import { videoTitle } from "@/lib/video";
import type { Playlist, Video } from "@/types";
import { ErrorState, Spinner } from "./states";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/input";

/** Adds a video to, or removes it from, the viewer's playlists. */
export default function PlaylistDialog({ video, onClose }: { video: Video; onClose: () => void }) {
  const { data, error, loading, reload, setData } = useApi<Playlist[]>(`/playlists?videoId=${video._id}`);
  const [title, setTitle] = useState("");

  const setContains = (id: string, contains: boolean) =>
    setData((lists) => lists.map((p) => (p._id === id ? { ...p, contains, count: p.count + (contains ? 1 : -1) } : p)));

  const toggle = async (playlist: Playlist) => {
    const url = `/playlists/${playlist._id}/videos/${video._id}`;
    try {
      await (playlist.contains ? api.delete(url) : api.put(url));
      setContains(playlist._id, !playlist.contains);
      toast.success(`${playlist.contains ? "Removed from" : "Added to"} ${playlist.title}`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const create = useSubmit(async () => {
    const { data: created } = await api.post<Playlist>("/playlists", { title: title.trim() });
    await api.put(`/playlists/${created._id}/videos/${video._id}`);
    setData((lists) => [{ ...created, count: 1, contains: true }, ...lists]);
    setTitle("");
    toast.success(`Added to ${created.title}`);
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Add to playlist</DialogTitle>
          <DialogDescription className="line-clamp-2">{videoTitle(video)}</DialogDescription>
        </DialogHeader>
        {loading ? (
          <Spinner />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <>
            <ul className="max-h-60 space-y-1 overflow-y-auto">
              {data?.map((playlist) => (
                <li key={playlist._id}>
                  <label className="flex cursor-pointer items-center gap-3 rounded-md p-2 hover:bg-secondary">
                    <input type="checkbox" className="h-4 w-4" checked={playlist.contains} onChange={() => toggle(playlist)} />
                    <span className="min-w-0 flex-1 truncate text-sm">{playlist.title}</span>
                    <span className="text-xs text-muted-foreground">{playlist.count}</span>
                  </label>
                </li>
              ))}
              {!data?.length && <li className="p-2 text-sm text-muted-foreground">You have no playlists yet.</li>}
            </ul>
            <form onSubmit={create.submit} className="flex gap-2 border-t pt-3">
              <Input aria-label="New playlist name" placeholder="New playlist name" value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} />
              <Button type="submit" disabled={create.busy || !title.trim()}>Create</Button>
            </form>
            {create.error && <p role="alert" className="text-sm text-red-500">{create.error}</p>}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
