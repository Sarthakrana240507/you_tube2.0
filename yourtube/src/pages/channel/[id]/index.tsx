import Link from "next/link";
import { useRouter } from "next/router";
import { useState } from "react";
import ChannelHeader from "@/components/ChannelHeader";
import Channeltabs, { availableTabs, type ChannelTab } from "@/components/Channeltabs";
import Channeldialogue from "@/components/channeldialogue";
import { ErrorState, Spinner } from "@/components/states";
import { Button } from "@/components/ui/button";
import SubscribeButton from "@/components/SubscribeButton";
import VideoFeed from "@/components/VideoFeed";
import PlaylistCard from "@/components/PlaylistCard";
import VideoCard from "@/components/videocard";
import VideoUploader from "@/components/VideoUploader";
import { useAuth } from "@/lib/AuthContext";
import { useApi } from "@/lib/useApi";
import { SOCIAL_SITES, type Channel, type Page, type Playlist, type Video } from "@/types";

/** The channel's public playlists. */
function ChannelPlaylists({ id }: { id: string }) {
  const { data, error, loading } = useApi<Playlist[]>(`/users/${encodeURIComponent(id)}/playlists`);
  if (loading) return <Spinner />;
  if (error) return <p role="alert" className="p-4 text-sm text-red-500">{error}</p>;
  if (!data?.length) return <p className="p-4 text-sm text-muted-foreground">No public playlists.</p>;
  return (
    <ul className="m-4 divide-y rounded-lg border">
      {data.map((playlist) => (
        <PlaylistCard key={playlist._id} playlist={playlist} />
      ))}
    </ul>
  );
}

/** A few of the channel's videos, for the Home tab. */
function Shelf({ title, url, onMore }: { title: string; url: string; onMore?: () => void }) {
  const { data } = useApi<Page<Video>>(url);
  if (!data?.items.length) return null;
  return (
    <section aria-label={title} className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">{title}</h2>
        {onMore && <Button variant="ghost" size="sm" onClick={onMore}>See all</Button>}
      </div>
      <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {data.items.map((video) => (
          <VideoCard key={video._id} video={video} />
        ))}
      </div>
    </section>
  );
}

function ChannelView({ id }: { id: string }) {
  const { user } = useAuth();
  const { data: channel, error, loading, reload } = useApi<Channel>(`/users/${encodeURIComponent(id)}`);
  const [tab, setTab] = useState<ChannelTab>("home");
  const [editing, setEditing] = useState(false);
  const [subscribers, setSubscribers] = useState<number>();
  const router = useRouter();

  if (loading) return <Spinner />;
  if (error || !channel) return <ErrorState message={error ?? "Channel not found"} onRetry={reload} />;

  const isOwner = user?._id === channel._id;
  const tabs = availableTabs(channel.tabs);
  const videoCount = channel.videoCount ?? 0;

  return (
    <div>
      <ChannelHeader
        channel={subscribers === undefined ? channel : { ...channel, subscriberCount: subscribers }}
        action={
          isOwner ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" asChild><Link href="/studio">Creator Studio</Link></Button>
              <Button variant="outline" asChild><Link href="/studio/customization">Customize channel</Link></Button>
              <Button variant="outline" onClick={() => setEditing(true)}>Edit channel</Button>
            </div>
          ) : (
            <SubscribeButton channelId={channel._id} onChange={setSubscribers} />
          )
        }
      />
      <Channeltabs tabs={tabs} active={tab} onChange={setTab} />

      {tab === "home" && (
        <div className="space-y-8 p-4">
          {isOwner && channel.channelname && videoCount === 0 && <VideoUploader onUploaded={(video) => router.push(`/studio/${video._id}`)} />}
          {videoCount === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">{isOwner ? "Your channel has no public videos yet." : "This channel has no videos yet."}</p>
          ) : (
            <>
              <Shelf title="Latest videos" url={`/videos?uploader=${channel._id}&sort=recent&limit=4`} onMore={() => setTab("videos")} />
              {videoCount > 4 && <Shelf title="Popular videos" url={`/videos?uploader=${channel._id}&sort=popular&limit=4`} onMore={() => setTab("videos")} />}
            </>
          )}
        </div>
      )}

      {tab === "videos" && (
        <div className="space-y-6 p-4">
          {isOwner && channel.channelname && (
            <VideoUploader onUploaded={(video) => router.push(`/studio/${video._id}`)} />
          )}
          <VideoFeed url={`/videos?uploader=${channel._id}`} emptyText="No videos uploaded yet." />
        </div>
      )}

      {tab === "playlists" && <ChannelPlaylists id={channel._id} />}

      {tab === "about" && (
        <div className="max-w-2xl space-y-4 p-4 text-sm">
          <p className="whitespace-pre-wrap">{channel.description || "No description yet."}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
            {channel.username && (<><dt className="text-muted-foreground">Handle</dt><dd>@{channel.username}</dd></>)}
            {channel.joinedon && (<><dt className="text-muted-foreground">Joined</dt><dd>{new Date(channel.joinedon).toLocaleDateString(undefined, { dateStyle: "long" })}</dd></>)}
            <dt className="text-muted-foreground">Subscribers</dt><dd>{(subscribers ?? channel.subscriberCount ?? 0).toLocaleString()}</dd>
            <dt className="text-muted-foreground">Videos</dt><dd>{videoCount.toLocaleString()}</dd>
            <dt className="text-muted-foreground">Total views</dt><dd>{(channel.totalViews ?? 0).toLocaleString()}</dd>
          </dl>
          {SOCIAL_SITES.some((site) => channel.socialLinks?.[site]) && (
            <div>
              <h2 className="mb-1 font-semibold">Links</h2>
              <ul className="space-y-1">
                {SOCIAL_SITES.filter((site) => channel.socialLinks?.[site]).map((site) => (
                  <li key={site}>
                    <a href={channel.socialLinks?.[site]} target="_blank" rel="noopener noreferrer nofollow" className="capitalize text-blue-500 hover:underline">{site}</a>
                  </li>
                ))}
              </ul>
            </div>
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
