import Link from "next/link";
import type { ReactNode } from "react";
import PlaylistCard from "@/components/PlaylistCard";
import RequireAuth from "@/components/RequireAuth";
import { Spinner } from "@/components/states";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import VideoCard from "@/components/videocard";
import { assetUrl } from "@/lib/config";
import { useApi } from "@/lib/useApi";
import { resumeProgress } from "@/lib/video";
import type { LibraryEntry, Playlist, SubscribedChannel, Video } from "@/types";

const SHOWN = 4;

/** A few items of one part of the library, with a link to all of it. */
function Section({ title, href, count, empty, loading, children }: { title: string; href: string; count?: number; empty: string; loading: boolean; children: ReactNode }) {
  const id = `library-${href.replace(/\W/g, "")}`;
  return (
    <section aria-labelledby={id} className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 id={id} className="text-lg font-semibold">
          {title}
          {count ? <span className="ml-2 text-sm font-normal text-muted-foreground">{count}</span> : null}
        </h2>
        <Link href={href} className="text-sm text-blue-500 hover:underline">See all</Link>
      </div>
      {loading ? <Spinner /> : children ?? <p className="text-sm text-muted-foreground">{empty}</p>}
    </section>
  );
}

const grid = "grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-4";

function Videos({ videos }: { videos: Video[] }) {
  return (
    <div className={grid}>
      {videos.slice(0, SHOWN).map((video) => (
        <VideoCard key={video._id} video={video} />
      ))}
    </div>
  );
}

function Library() {
  const history = useApi<LibraryEntry[]>("/history?limit=12");
  const later = useApi<LibraryEntry[]>("/watch-later");
  const liked = useApi<LibraryEntry[]>("/reactions/liked");
  const mine = useApi<Playlist[]>("/playlists");
  const saved = useApi<Playlist[]>("/playlists/saved");
  const channels = useApi<SubscribedChannel[]>("/subscriptions");
  const downloads = useApi<Video[]>("/downloads");

  const unfinished = (history.data ?? []).filter((entry) => resumeProgress(entry) !== undefined).slice(0, SHOWN);
  const none = (list?: unknown[]) => (list?.length ? undefined : null);

  return (
    <div className="space-y-10">
      <Section title="Continue watching" href="/history" empty="Videos you stop part way appear here." loading={history.loading}>
        {unfinished.length ? (
          <div className={grid}>
            {unfinished.map((entry) => (
              <VideoCard key={entry._id} video={entry.videoid} progress={resumeProgress(entry)} />
            ))}
          </div>
        ) : null}
      </Section>

      <Section title="History" href="/history" empty="Videos you watch appear here." loading={history.loading}>
        {history.data?.length ? <Videos videos={history.data.map((entry) => entry.videoid)} /> : none(history.data)}
      </Section>

      <Section title="Watch later" href="/watch-later" count={later.data?.length} empty="Save videos to watch later." loading={later.loading}>
        {later.data?.length ? <Videos videos={later.data.map((entry) => entry.videoid)} /> : none(later.data)}
      </Section>

      <Section title="Liked videos" href="/liked" count={liked.data?.length} empty="Videos you like appear here." loading={liked.loading}>
        {liked.data?.length ? <Videos videos={liked.data.map((entry) => entry.videoid)} /> : none(liked.data)}
      </Section>

      <Section title="Your playlists" href="/playlists" count={mine.data?.length} empty="Create playlists from any video's menu." loading={mine.loading}>
        {mine.data?.length ? (
          <ul className="divide-y rounded-lg border">
            {mine.data.slice(0, SHOWN).map((playlist) => (
              <PlaylistCard key={playlist._id} playlist={playlist} showVisibility />
            ))}
          </ul>
        ) : null}
      </Section>

      <Section title="Saved playlists" href="/playlists" count={saved.data?.length} empty="Save other people's playlists to keep them here." loading={saved.loading}>
        {saved.data?.length ? (
          <ul className="divide-y rounded-lg border">
            {saved.data.slice(0, SHOWN).map((playlist) => (
              <PlaylistCard key={playlist._id} playlist={playlist} />
            ))}
          </ul>
        ) : null}
      </Section>

      <Section title="Subscriptions" href="/subscriptions" count={channels.data?.length} empty="Channels you subscribe to appear here." loading={channels.loading}>
        {channels.data?.length ? (
          <ul className="flex flex-wrap gap-4">
            {channels.data.slice(0, 8).map((channel) => (
              <li key={channel._id}>
                <Link href={`/channel/${channel._id}`} className="flex w-24 flex-col items-center gap-1 text-center text-sm hover:underline">
                  <Avatar className="h-16 w-16">
                    <AvatarImage src={assetUrl(channel.image)} alt="" />
                    <AvatarFallback>{channel.name[0]}</AvatarFallback>
                  </Avatar>
                  <span className="line-clamp-2">{channel.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </Section>

      <Section title="Downloads" href="/downloads" count={downloads.data?.length} empty="Videos you download appear here." loading={downloads.loading}>
        {downloads.data?.length ? <Videos videos={downloads.data} /> : null}
      </Section>
    </div>
  );
}

export default function Page() {
  return (
    <div className="max-w-6xl p-4 md:p-6">
      <h1 className="mb-6 text-2xl font-bold">Library</h1>
      <RequireAuth>{() => <Library />}</RequireAuth>
    </div>
  );
}
