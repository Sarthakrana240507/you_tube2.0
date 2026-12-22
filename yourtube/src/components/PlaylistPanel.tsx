import Link from "next/link";
import { useEffect, useRef } from "react";
import { videoTitle } from "@/lib/video";
import type { LibraryEntry, PlaylistDetail } from "@/types";

/** The playlist being played: where we are in it, and the other videos. */
export default function PlaylistPanel({ playlist, entries, currentId }: { playlist: PlaylistDetail; entries: LibraryEntry[]; currentId: string }) {
  const current = useRef<HTMLLIElement>(null);
  const index = entries.findIndex((entry) => entry.videoid._id === currentId);

  useEffect(() => {
    current.current?.scrollIntoView({ block: "nearest" });
  }, [currentId]);

  return (
    <section aria-label="Playlist" className="overflow-hidden rounded-xl border">
      <header className="border-b bg-secondary p-3">
        <h2 className="line-clamp-2 text-sm font-semibold">
          <Link href={`/playlists/${playlist._id}`} className="hover:underline">{playlist.title}</Link>
        </h2>
        <p className="text-xs text-muted-foreground">
          {playlist.owner?.name ? `${playlist.owner.name} • ` : ""}
          {index >= 0 ? `${index + 1} / ${entries.length}` : `${entries.length} videos`}
        </p>
      </header>
      <ol className="max-h-80 overflow-y-auto">
        {entries.map((entry, i) => {
          const active = entry.videoid._id === currentId;
          return (
            <li key={entry._id} ref={active ? current : undefined} className={active ? "bg-secondary" : ""}>
              <Link href={`/watch/${entry.videoid._id}?list=${playlist._id}`} aria-current={active ? "true" : undefined} className="flex gap-2 px-3 py-2 text-sm hover:bg-secondary">
                <span className="w-5 shrink-0 text-muted-foreground">{active ? "▶" : i + 1}</span>
                <span className="line-clamp-2">{videoTitle(entry.videoid)}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
