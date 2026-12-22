import { ListVideo } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { assetUrl } from "@/lib/config";
import type { Playlist } from "@/types";

export const VISIBILITY_LABELS = { public: "Public", unlisted: "Unlisted", private: "Private" } as const;

/** A playlist as a row: picture, title, size, who made it, and an optional action. */
export default function PlaylistCard({ playlist, action, showVisibility }: { playlist: Omit<Playlist, "contains"> & { contains?: boolean }; action?: ReactNode; showVisibility?: boolean }) {
  const picture = assetUrl(playlist.thumbnail);
  return (
    <li className="flex items-center gap-3 p-3">
      <Link href={`/playlists/${playlist._id}`} className="relative aspect-video w-32 shrink-0 overflow-hidden rounded-lg bg-muted" aria-hidden="true" tabIndex={-1}>
        {picture ? <img src={picture} alt="" className="h-full w-full object-cover" /> : <ListVideo className="absolute inset-0 m-auto h-6 w-6 text-muted-foreground" />}
      </Link>
      <Link href={`/playlists/${playlist._id}`} className="min-w-0 flex-1">
        <span className="block truncate font-medium">{playlist.title}</span>
        <span className="block text-sm text-muted-foreground">
          {playlist.count} {playlist.count === 1 ? "video" : "videos"}
          {playlist.owner?.name ? ` • ${playlist.owner.name}` : ""}
          {showVisibility ? ` • ${VISIBILITY_LABELS[playlist.visibility]}` : ""}
        </span>
      </Link>
      {action}
    </li>
  );
}
