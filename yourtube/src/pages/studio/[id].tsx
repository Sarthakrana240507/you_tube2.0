import Link from "next/link";
import { useRouter } from "next/router";
import { useState } from "react";
import { toast } from "sonner";
import CaptionManager from "@/components/CaptionManager";
import AnalyticsView from "@/components/studio/AnalyticsView";
import StudioPage from "@/components/studio/StudioPage";
import { ErrorState, Spinner } from "@/components/states";
import StudioComments from "@/components/StudioComments";
import { Button } from "@/components/ui/button";
import VideoEditForm from "@/components/VideoEditForm";
import { isProcessing, statusLabel } from "@/components/VideoStatus";
import api, { errorMessage } from "@/lib/axiosinstance";
import { formatWatchTime } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import { usePolling } from "@/lib/usePolling";
import { videoTitle } from "@/lib/video";
import type { StudioVideo } from "@/types";


function Editor({ id }: { id: string }) {
  const router = useRouter();
  const path = `/studio/videos/${encodeURIComponent(id)}`;
  const { data: video, error, loading, reload, setData } = useApi<StudioVideo>(path);
  const [busy, setBusy] = useState(false);

  // Only the processing fields are refreshed, so that typing is never overwritten.
  usePolling(isProcessing(video), () => {
    api
      .get<StudioVideo>(path)
      .then(({ data }) => setData(() => data))
      .catch((err) => console.warn("Could not refresh:", errorMessage(err)));
  });

  if (loading) return <Spinner />;
  if (error || !video) return <ErrorState message={error ?? "Video not found"} onRetry={reload} />;

  const act = async (request: () => Promise<void>) => {
    setBusy(true);
    try {
      await request();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const retry = () =>
    act(async () => {
      const { data } = await api.post<StudioVideo>(`/videos/${id}/reprocess`);
      setData(() => data);
    });

  const remove = () => {
    if (!window.confirm(`Delete "${videoTitle(video)}" for good? Its comments and files are removed too.`)) return;
    act(async () => {
      await api.delete(`/videos/${id}`);
      toast.success("Video deleted");
      await router.push("/studio/content");
    });
  };

  const stats = [
    ["Views", video.views ?? 0],
    ["Likes", video.Like ?? 0],
    ["Dislikes", video.Dislike ?? 0],
    ["Watch time", formatWatchTime(video.watchSeconds ?? 0)],
    ["Comments", video.commentCount],
    ["In playlists", video.playlistCount],
  ] as const;

  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <h1 className="break-words text-2xl font-bold">{videoTitle(video)}</h1>
        <p role="status" className={`text-sm ${video.processing?.state === "failed" ? "text-red-500" : "text-muted-foreground"}`}>
          {statusLabel(video)}
          {video.processing?.error ? ` – ${video.processing.error}` : ""}
        </p>
        {(video.qualities?.length ?? 0) > 0 && (
          <p className="text-xs text-muted-foreground">Qualities: {video.qualities?.map((q) => `${q}p`).join(", ")}</p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" asChild><Link href="/studio/content">All videos</Link></Button>
          <Button variant="outline" size="sm" asChild><Link href={`/watch/${video._id}`}>Watch</Link></Button>
          {video.processing?.state === "failed" && (
            <Button size="sm" disabled={busy} onClick={retry}>Try processing again</Button>
          )}
          <Button variant="destructive" size="sm" disabled={busy} onClick={remove}>Delete video</Button>
        </div>
      </header>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {stats.map(([label, value]) => (
          <div key={label} className="rounded-lg border p-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="performance-heading" className="space-y-3">
        <h2 id="performance-heading" className="text-lg font-semibold">Performance</h2>
        <AnalyticsView videoId={video._id} compact />
      </section>

      <VideoEditForm video={video} onSaved={(saved) => setData(() => saved)} />

      <section aria-labelledby="subtitles-heading">
        <h2 id="subtitles-heading" className="mb-3 text-lg font-semibold">Subtitles</h2>
        <CaptionManager videoId={video._id} />
      </section>

      <section aria-labelledby="comments-heading">
        <h2 id="comments-heading" className="mb-3 text-lg font-semibold">Comments</h2>
        <StudioComments videoId={video._id} />
      </section>
    </div>
  );
}

export default function Page() {
  const { query } = useRouter();
  return (
    <StudioPage title="Video details">
      {() => (typeof query.id === "string" ? <div className="max-w-3xl"><Editor key={query.id} id={query.id} /></div> : <Spinner />)}
    </StudioPage>
  );
}
