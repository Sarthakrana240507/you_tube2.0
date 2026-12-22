import { Copy, Mail, Send } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { formatDuration, videoTitle } from "@/lib/video";
import type { Video } from "@/types";
import { Button } from "./ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "./ui/dialog";
import { Input } from "./ui/input";

/** The link people can open: the watch page, optionally at a chosen second. */
export const shareLink = (video: Video, start = 0) =>
  `${window.location.origin}/watch/${video._id}${start > 0 ? `?t=${Math.floor(start)}` : ""}`;

/** Copy, the phone's share menu, and links to other apps for any address. */
export function ShareLinks({ title, url, label = "Link" }: { title: string; url: string; label?: string }) {
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy. Select the link and copy it yourself.");
    }
  };

  const nativeShare = async () => {
    try {
      await navigator.share({ title, url });
    } catch (error) {
      if ((error as Error).name !== "AbortError") toast.error("Could not open the share menu");
    }
  };

  const text = encodeURIComponent(title);
  const link = encodeURIComponent(url);
  const targets = [
    { name: "WhatsApp", href: `https://wa.me/?text=${text}%20${link}` },
    { name: "X", href: `https://twitter.com/intent/tweet?text=${text}&url=${link}` },
    { name: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${link}` },
    { name: "Telegram", href: `https://t.me/share/url?url=${link}&text=${text}` },
  ];

  return (
    <>
      <div className="flex gap-2">
        <Input readOnly aria-label={label} value={url} onFocus={(e) => e.currentTarget.select()} />
        <Button onClick={copy}>
          <Copy className="h-4 w-4" /> Copy
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        {canShare && (
          <Button variant="secondary" onClick={nativeShare}>
            <Send className="h-4 w-4" /> Share via…
          </Button>
        )}
        {targets.map(({ name, href }) => (
          <Button key={name} variant="secondary" asChild>
            <a href={href} target="_blank" rel="noopener noreferrer">{name}</a>
          </Button>
        ))}
        <Button variant="secondary" asChild>
          <a href={`mailto:?subject=${text}&body=${link}`}>
            <Mail className="h-4 w-4" /> Email
          </a>
        </Button>
      </div>
    </>
  );
}

/** Sharing a playlist: the same links, and a word on who can open it. */
export function SharePlaylistDialog({ playlist, onClose }: { playlist: { _id: string; title: string; visibility: string }; onClose: () => void }) {
  const url = `${window.location.origin}/playlists/${playlist._id}`;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Share playlist</DialogTitle>
          <DialogDescription className="line-clamp-2">{playlist.title}</DialogDescription>
        </DialogHeader>
        <ShareLinks title={playlist.title} url={url} />
        {playlist.visibility === "private" && <p className="text-xs text-muted-foreground">This playlist is private. Only you can open this link. Change it to Unlisted or Public to share it.</p>}
        {playlist.visibility === "unlisted" && <p className="text-xs text-muted-foreground">This playlist is unlisted. Anyone with the link can open it.</p>}
        {playlist.visibility === "public" && <p className="text-xs text-muted-foreground">This playlist is public. It is also shown on your channel.</p>}
      </DialogContent>
    </Dialog>
  );
}

export default function ShareDialog({ video, currentTime = 0, onClose }: { video: Video; currentTime?: number; onClose: () => void }) {
  const [withTime, setWithTime] = useState(false);
  const start = Math.floor(currentTime);
  const url = shareLink(video, withTime ? start : 0);
  const title = videoTitle(video);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Share</DialogTitle>
          <DialogDescription className="line-clamp-2">{title}</DialogDescription>
        </DialogHeader>

        <ShareLinks title={title} url={url} label="Video link" />

        {start > 0 && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={withTime} onChange={(e) => setWithTime(e.target.checked)} />
            Start at {formatDuration(start)}
          </label>
        )}

        {video.visibility === "private" && <p className="text-xs text-muted-foreground">This video is private. Only you can open this link.</p>}
        {video.visibility === "unlisted" && <p className="text-xs text-muted-foreground">This video is unlisted. Anyone with the link can watch it.</p>}
        {video.status && video.status !== "published" && <p className="text-xs text-muted-foreground">This video is not published yet, so others cannot open the link.</p>}
      </DialogContent>
    </Dialog>
  );
}
