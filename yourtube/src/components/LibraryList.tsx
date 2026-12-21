import { MoreVertical, Play, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { errorMessage } from "@/lib/axiosinstance";
import { useApi } from "@/lib/useApi";
import { timeAgo } from "@/lib/video";
import type { LibraryEntry } from "@/types";
import { EmptyState, ErrorState, Spinner } from "./states";
import { Button } from "./ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./ui/dropdown-menu";
import VideoRow from "./VideoRow";

interface Props {
  url: string;
  icon: LucideIcon;
  emptyTitle: string;
  emptyText: string;
  addedLabel: string;
  removeLabel: string;
  /** Removes the entry on the server. */
  remove: (entry: LibraryEntry) => Promise<unknown>;
}

/** Shared list for history, liked videos and watch later. */
export default function LibraryList({ url, icon, emptyTitle, emptyText, addedLabel, removeLabel, remove }: Props) {
  const { data, error, loading, reload, setData } = useApi<LibraryEntry[]>(url);

  if (loading) return <Spinner />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data?.length) return <EmptyState icon={icon} title={emptyTitle} text={emptyText} />;

  const handleRemove = async (entry: LibraryEntry) => {
    try {
      await remove(entry);
      setData((rows) => rows.filter((row) => row._id !== entry._id));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {data.length} {data.length === 1 ? "video" : "videos"}
        </p>
        <Button asChild>
          <Link href={`/watch/${data[0].videoid._id}`}>
            <Play className="h-4 w-4" /> Play first
          </Link>
        </Button>
      </div>
      {data.map((entry) => (
        <VideoRow
          key={entry._id}
          video={entry.videoid}
          note={`${addedLabel} ${timeAgo(entry.watchedAt ?? entry.createdAt)}`}
          action={
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="More options">
                  <MoreVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => handleRemove(entry)}>
                  <X className="mr-2 h-4 w-4" />
                  {removeLabel}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          }
        />
      ))}
    </div>
  );
}
