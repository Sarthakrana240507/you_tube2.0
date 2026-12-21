import { Phone } from "lucide-react";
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
import api, { errorMessage } from "@/lib/axiosinstance";
import { useAuth } from "@/lib/AuthContext";
import { useApi } from "@/lib/useApi";
import type { Page, Video } from "@/types";

function WatchView({ id }: { id: string }) {
  const router = useRouter();
  const { user } = useAuth();
  const { data: video, error, loading, reload } = useApi<Video>(`/videos/${encodeURIComponent(id)}`);
  const { data: more } = useApi<Page<Video>>(`/videos/${encodeURIComponent(id)}/related?limit=20`);
  const commentsRef = useRef<HTMLDivElement>(null);
  const viewSent = useRef(false);
  const userId = user?._id;
  const loaded = Boolean(video);

  // One view per page visit (repeat-view protection arrives in Phase 4).
  useEffect(() => {
    if (!loaded || viewSent.current) return;
    viewSent.current = true;
    api.post(`/videos/${id}/view`).catch((err) => console.warn("View not counted:", errorMessage(err)));
  }, [loaded, id]);

  useEffect(() => {
    if (!loaded || !userId) return;
    api.post(`/history/${id}`).catch((err) => console.warn("History not saved:", errorMessage(err)));
  }, [loaded, id, userId]);

  if (loading) return <Spinner />;
  if (error || !video) return <ErrorState message={error ?? "Video not found"} onRetry={reload} />;

  const related = more?.items ?? [];

  return (
    <div className="mx-auto max-w-[1700px] p-3 md:p-6">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-4">
        <div className="space-y-4 xl:col-span-3">
          <Videopplayer
            video={video}
            nextVideoId={related[0]?._id}
            onShowComments={() => commentsRef.current?.scrollIntoView({ behavior: "smooth" })}
            onCloseSite={() => router.push("/")}
          />
          <VideoInfo key={userId ?? "guest"} video={video} />
          <div ref={commentsRef}>
            <Comments videoId={id} />
          </div>
        </div>
        <aside className="space-y-4">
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
