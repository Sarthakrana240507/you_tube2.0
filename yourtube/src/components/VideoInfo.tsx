import { Clock, Download, Share2, ThumbsDown, ThumbsUp } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import api, { errorMessage } from "@/lib/axiosinstance";
import { useAuth } from "@/lib/AuthContext";
import { useApi } from "@/lib/useApi";
import { publishedDate, timeAgo, videoSrc, videoTitle, viewCount } from "@/lib/video";
import { assetUrl } from "@/lib/config";
import type { Video } from "@/types";
import { Button } from "./ui/button";
import { ChannelAvatar, ChannelLink } from "./videocard";
import ShareDialog from "./ShareDialog";
import SubscribeButton from "./SubscribeButton";
import VideoMenu from "./VideoMenu";

interface Reaction {
  liked: boolean;
  disliked: boolean;
}

export default function VideoInfo({ video }: { video: Video }) {
  const { user, setUser } = useAuth();
  const reaction = useApi<Reaction>(user ? `/reactions/${video._id}` : null);
  const later = useApi<{ saved: boolean }>(user ? `/watch-later/${video._id}` : null);

  const [counts, setCounts] = useState({ likes: video.Like ?? 0, dislikes: video.Dislike ?? 0 });
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sharing, setSharing] = useState<number | null>(null);
  const description = video.description || "No description available.";
  // Videos hosted elsewhere, and ones without a stored file, cannot be downloaded.
  const published = publishedDate(video);
  const canDownload = Boolean(video.playback?.download || video.filepath);

  const requireUser = (action: string) => {
    if (!user) toast.info(`Sign in to ${action}`);
    return user;
  };

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    try {
      await task();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const react = (kind: "like" | "dislike") => {
    const me = requireUser(`${kind} videos`);
    if (!me) return;
    // The numbers change at once; the server's answer then settles them, or they go back if it fails.
    const wasCounts = counts;
    const was = { liked: Boolean(reaction.data?.liked), disliked: Boolean(reaction.data?.disliked) };
    const now = { liked: kind === "like" ? !was.liked : false, disliked: kind === "dislike" ? !was.disliked : false };
    setCounts({
      likes: wasCounts.likes + Number(now.liked) - Number(was.liked),
      dislikes: wasCounts.dislikes + Number(now.disliked) - Number(was.disliked),
    });
    reaction.setData(() => now);
    run(async () => {
      try {
        const { data } = await api.post<Reaction & { likes: number; dislikes: number }>(`/reactions/${video._id}/${kind}`);
        setCounts({ likes: data.likes, dislikes: data.dislikes });
        reaction.setData(() => ({ liked: data.liked, disliked: data.disliked }));
      } catch (error) {
        setCounts(wasCounts);
        reaction.setData(() => was);
        throw error;
      }
    });
  };

  const saveForLater = () => {
    const me = requireUser("save videos");
    if (!me) return;
    run(async () => {
      const { data } = await api.post<{ saved: boolean }>(`/watch-later/${video._id}`);
      later.setData(() => data);
      toast.success(data.saved ? "Saved to Watch later" : "Removed from Watch later");
    });
  };

  const download = () => {
    const me = requireUser("download videos");
    if (!me) return;
    run(async () => {
      const { data } = await api.post<{ downloads: string[]; lastDownload: string }>(`/downloads/${video._id}`);
      const link = document.createElement("a");
      // Our server answers ?download=1 with an attachment; other hosts open in a new tab.
      const stored = assetUrl(video.playback?.download);
      link.href = stored ?? (video.filepath ? `${videoSrc(video)}?download=1` : videoSrc(video));
      link.target = "_blank";
      link.rel = "noopener";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setUser({ ...me, ...data });
      toast.success("Download started and saved to your profile");
    });
  };

  return (
    <section className="space-y-3">
      <h1 className="text-xl font-bold">{videoTitle(video)}</h1>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <ChannelAvatar video={video} />
          <ChannelLink video={video} className="text-sm font-medium" />
          {video.uploader && <SubscribeButton channelId={video.uploader} showCount />}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant={reaction.data?.liked ? "default" : "secondary"} size="sm" disabled={busy} aria-pressed={Boolean(reaction.data?.liked)} aria-label="Like" onClick={() => react("like")}>
            <ThumbsUp className="h-4 w-4" /> {counts.likes}
          </Button>
          <Button variant={reaction.data?.disliked ? "default" : "secondary"} size="sm" disabled={busy} aria-pressed={Boolean(reaction.data?.disliked)} aria-label="Dislike" onClick={() => react("dislike")}>
            <ThumbsDown className="h-4 w-4" /> {counts.dislikes}
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setSharing(document.querySelector("video")?.currentTime ?? 0)}>
            <Share2 className="h-4 w-4" /> Share
          </Button>
          <Button variant={later.data?.saved ? "default" : "secondary"} size="sm" disabled={busy} aria-pressed={Boolean(later.data?.saved)} onClick={saveForLater}>
            <Clock className="h-4 w-4" /> {later.data?.saved ? "Saved" : "Watch later"}
          </Button>
          {canDownload && (
            <Button variant="secondary" size="sm" disabled={busy} onClick={download}>
              <Download className="h-4 w-4" /> Download
            </Button>
          )}
          <Button variant="secondary" size="sm" asChild>
            <Link href="/premium">{user?.isPremium ? "Premium ✓" : "Buy Premium"}</Link>
          </Button>
          <VideoMenu video={video} hideSave />
          {user && video.uploader === user._id && (
            <Button variant="outline" size="sm" asChild>
              <Link href={`/studio/${video._id}`}>Edit video</Link>
            </Button>
          )}
        </div>
      </div>

      <div className="rounded-xl bg-secondary p-3 text-sm">
        <p className="mb-1 font-medium">
          {viewCount(video)} • Published {published ? `${new Date(published).toLocaleDateString(undefined, { dateStyle: "medium" })} (${timeAgo(published)})` : "just now"}
        </p>
        <p className={`whitespace-pre-wrap ${expanded ? "" : "line-clamp-3"}`}>{description}</p>
        {(video.tags?.length ?? 0) > 0 && (
          <p className="mt-2 flex flex-wrap gap-2 text-blue-500">
            {video.tags?.map((tag) => (
              <Link key={tag} href={`/search?q=${encodeURIComponent(tag)}`}>#{tag}</Link>
            ))}
          </p>
        )}
        {video.license === "cc-by" && <p className="mt-2 text-xs text-muted-foreground">Licence: Creative Commons Attribution</p>}
        {description.length > 200 && (
          <button className="mt-2 text-xs font-semibold" onClick={() => setExpanded(!expanded)}>
            {expanded ? "Show less" : "Show more"}
          </button>
        )}
      </div>
      {sharing !== null && <ShareDialog video={video} currentTime={sharing} onClose={() => setSharing(null)} />}
    </section>
  );
}
