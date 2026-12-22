import { toast } from "sonner";
import { useState } from "react";
import api from "@/lib/axiosinstance";
import { useSubmit } from "@/lib/useSubmit";
import type { PlaylistDetail, PlaylistVisibility } from "@/types";
import { VISIBILITY_LABELS } from "./PlaylistCard";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";

/** Rename a playlist, describe it and choose who can see it. */
export default function PlaylistEditDialog({ playlist, onSaved, onClose }: { playlist: PlaylistDetail; onSaved: (changes: Partial<PlaylistDetail>) => void; onClose: () => void }) {
  const [title, setTitle] = useState(playlist.title);
  const [description, setDescription] = useState(playlist.description ?? "");
  const [visibility, setVisibility] = useState<PlaylistVisibility>(playlist.visibility);
  const { submit, busy, error } = useSubmit(async () => {
    const { data } = await api.patch<PlaylistDetail>(`/playlists/${playlist._id}`, { title: title.trim(), description: description.trim(), visibility });
    onSaved({ title: data.title, description: data.description, visibility: data.visibility });
    toast.success("Playlist saved");
    onClose();
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit playlist</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="playlist-title">Title</Label>
            <Input id="playlist-title" value={title} maxLength={100} required onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="playlist-description">Description</Label>
            <Textarea id="playlist-description" rows={3} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="playlist-visibility">Who can see it</Label>
            <select id="playlist-visibility" value={visibility} onChange={(e) => setVisibility(e.target.value as PlaylistVisibility)} className="w-full rounded-md border bg-background p-2 text-sm">
              <option value="public">{VISIBILITY_LABELS.public}: anyone, and it is shown on your channel</option>
              <option value="unlisted">{VISIBILITY_LABELS.unlisted}: anyone with the link</option>
              <option value="private">{VISIBILITY_LABELS.private}: only you</option>
            </select>
          </div>
          {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy || !title.trim()}>{busy ? "Saving..." : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
