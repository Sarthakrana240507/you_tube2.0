import Link from "next/link";
import { useRouter } from "next/router";
import { useState } from "react";
import ChannelHeader from "@/components/ChannelHeader";
import Channeltabs, { type ChannelTab } from "@/components/Channeltabs";
import Channeldialogue from "@/components/channeldialogue";
import { ErrorState, Spinner } from "@/components/states";
import { Button } from "@/components/ui/button";
import SubscribeButton from "@/components/SubscribeButton";
import VideoFeed from "@/components/VideoFeed";
import VideoUploader from "@/components/VideoUploader";
import { useAuth } from "@/lib/AuthContext";
import { useApi } from "@/lib/useApi";
import type { Channel } from "@/types";

function ChannelView({ id }: { id: string }) {
  const { user } = useAuth();
  const { data: channel, error, loading, reload } = useApi<Channel>(`/users/${encodeURIComponent(id)}`);
  const [tab, setTab] = useState<ChannelTab>("videos");
  const [editing, setEditing] = useState(false);
  const [subscribers, setSubscribers] = useState<number>();
  const router = useRouter();

  if (loading) return <Spinner />;
  if (error || !channel) return <ErrorState message={error ?? "Channel not found"} onRetry={reload} />;

  const isOwner = user?._id === channel._id;

  return (
    <div>
      <ChannelHeader
        channel={subscribers === undefined ? channel : { ...channel, subscriberCount: subscribers }}
        action={
          isOwner ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" asChild><Link href="/studio">Manage videos</Link></Button>
              <Button variant="outline" onClick={() => setEditing(true)}>Edit channel</Button>
            </div>
          ) : (
            <SubscribeButton channelId={channel._id} onChange={setSubscribers} />
          )
        }
      />
      <Channeltabs active={tab} onChange={setTab} />

      {tab === "videos" ? (
        <div className="space-y-6 p-4">
          {isOwner && channel.channelname && (
            <VideoUploader onUploaded={(video) => router.push(`/studio/${video._id}`)} />
          )}
          <VideoFeed url={`/videos?uploader=${channel._id}`} emptyText="No videos uploaded yet." />
        </div>
      ) : (
        <div className="max-w-2xl space-y-3 p-4 text-sm">
          <p className="whitespace-pre-wrap">{channel.description || "No description yet."}</p>
          {channel.joinedon && (
            <p className="text-muted-foreground">Joined {new Date(channel.joinedon).toLocaleDateString()}</p>
          )}
        </div>
      )}

      {isOwner && <Channeldialogue isopen={editing} onclose={() => setEditing(false)} mode="edit" onSaved={reload} />}
    </div>
  );
}

export default function ChannelPage() {
  const { query } = useRouter();
  return typeof query.id === "string" ? <ChannelView key={query.id} id={query.id} /> : <Spinner />;
}
