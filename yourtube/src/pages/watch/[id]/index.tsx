import { Phone } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useRef, useState } from "react";
import Comments from "@/components/Comments";
import OnlineFriends from "@/components/OnlineFriends";
import RelatedVideos from "@/components/RelatedVideos";
import { ErrorState, Spinner } from "@/components/states";
import { Button } from "@/components/ui/button";
import VideoCall from "@/components/VideoCall";
import VideoInfo from "@/components/VideoInfo";
import Videopplayer from "@/components/Videopplayer";
import { isProcessing, statusLabel } from "@/components/VideoStatus";
import api, { errorMessage } from "@/lib/axiosinstance";
import { useAuth } from "@/lib/AuthContext";
import { useApi } from "@/lib/useApi";
import { usePolling } from "@/lib/usePolling";
import { usePreference } from "@/lib/usePreference";
import type { Page, Video } from "@/types";

function WatchView({ id }: { id: string }) {
  const router = useRouter();
  const { user } = useAuth();
  const { data: video, error, loading, reload, setData } = useApi<Video>(`/videos/${encodeURIComponent(id)}`);
  const { data: more } = useApi<Page<Video>>(`/videos/${encodeURIComponent(id)}/related?limit=20`);
  const commentsRef = useRef<HTMLDivElement>(null);
  const [theater, setTheater] = usePreference("theater", false);
  const userId = user?._id;
  const requestedStart = Number(router.query.t);
  const startAt = Number.isFinite(requestedStart) && requestedStart > 0 ? Math.floor(requestedStart) : undefined;
  // Only a video that can play counts as watched.
  const loaded = Boolean(video) && !isProcessing(video) && video?.processing?.state !== "failed";

  usePolling(isProcessing(video), () => {
    api
      .get<Video>(`/videos/${encodeURIComponent(id)}`)
      .then(({ data }) => setData(() => data))
      .catch((err) => console.warn("Could not refresh:", errorMessage(err)));
  });

  // Views are counted by the player, from what it has really played (see useWatchTracking).
  useEffect(() => {
    if (!loaded || !userId) return;
    api.post(`/history/${id}`).catch((err) => console.warn("History not saved:", errorMessage(err)));
  }, [loaded, id, userId]);

  if (loading) return <Spinner />;
  if (error || !video) {
    return (
      <>
        <ErrorState message={error ?? "Video not found"} onRetry={reload} />
        {!userId && (
          <p className="text-center">
            <Link href={`/login?next=${encodeURIComponent(router.asPath)}`} className="text-sm underline">Sign in</Link>
          </p>
        )}
      </>
    );
  }

  const related = more?.items ?? [];

  return (
    <div className="mx-auto max-w-[1700px] p-3 md:p-6">
      {/* The player stays in the same place in the page when theater mode changes, so it keeps playing. */}
      <div className="grid grid-cols-1 gap-x-6 gap-y-4 xl:grid-cols-4">
        <div className={theater ? "xl:col-span-4" : "xl:col-span-3"}>
          {isProcessing(video) || video.processing?.state === "failed" ? (
            // Only the owner gets this far before a video is ready.
            <div role="status" className="flex aspect-video flex-col items-center justify-center gap-3 rounded-xl bg-black p-4 text-center text-white">
              <p>{statusLabel(video)}</p>
              <Link href={`/studio/${video._id}`} className="text-sm underline">Open in your videos</Link>
            </div>
          ) : (
            <Videopplayer
              video={video}
              nextVideoId={related[0]?._id}
              theater={theater}
              onTheater={() => setTheater(!theater)}
              onShowComments={() => commentsRef.current?.scrollIntoView({ behavior: "smooth" })}
              onCloseSite={() => router.push("/")}
              startAt={startAt}
            />
          )}
        </div>
        <div className="space-y-4 xl:col-span-3 xl:row-start-2">
          <VideoInfo key={userId ?? "guest"} video={video} />
          <div ref={commentsRef}>
            <Comments videoId={id} ownerId={video.uploader} closed={video.commentsEnabled === false} />
          </div>
        </div>
        <aside className={`space-y-4 xl:col-start-4 ${theater ? "xl:row-start-2" : "xl:row-span-2 xl:row-start-1"}`}>
          <Button variant="outline" className="w-full" onClick={() => router.push(`/watch/${id}?call=true`)}>
            <Phone className="h-4 w-4" /> Start video call
          </Button>
          <OnlineFriends />
          <RelatedVideos videos={related} />
        </aside>
      </div>
    </div>
  );
}

export default function WatchPage() {
  const router = useRouter();
  const { user, ready } = useAuth();
  const [guestId] = useState(() => `guest-${Math.floor(Math.random() * 1e9)}`);
  const { id, call, friend } = router.query;

  if (!router.isReady || !ready || typeof id !== "string") return <Spinner />;
  if (call === "true") {
    return <VideoCall myId={user?._id ?? guestId} friendId={typeof friend === "string" ? friend : ""} />;
  }
  return <WatchView key={id} id={id} />;
}
