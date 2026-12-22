import { Clapperboard, Pencil, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useState } from "react";
import { toast } from "sonner";
import StudioPage from "@/components/studio/StudioPage";
import { EmptyState, ErrorState, Spinner } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import VideoUploader from "@/components/VideoUploader";
import { isProcessing, statusLabel, StudioThumbnail } from "@/components/VideoStatus";
import api, { errorMessage } from "@/lib/axiosinstance";
import { useApi } from "@/lib/useApi";
import { usePolling } from "@/lib/usePolling";
import { publishedDate, timeAgo, videoTitle } from "@/lib/video";
import type { StudioVideo } from "@/types";

const FILTERS = [
  { id: "all", label: "All", test: () => true },
  { id: "drafts", label: "Drafts", test: (v: StudioVideo) => v.status === "draft" },
  { id: "published", label: "Published", test: (v: StudioVideo) => (v.status ?? "published") === "published" && (v.visibility ?? "public") === "public" },
  { id: "scheduled", label: "Scheduled", test: (v: StudioVideo) => v.status === "scheduled" },
  { id: "private", label: "Private", test: (v: StudioVideo) => v.visibility === "private" },
  { id: "unlisted", label: "Unlisted", test: (v: StudioVideo) => v.visibility === "unlisted" },
] as const;

function Content() {
  const router = useRouter();
  const { data, error, loading, reload, setData } = useApi<StudioVideo[]>("/studio/videos");
  const [uploading, setUploading] = useState(router.query.new === "1");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [search, setSearch] = useState("");

  const refresh = () => {
    api
      .get<StudioVideo[]>("/studio/videos")
      .then(({ data: fresh }) => setData(() => fresh))
      .catch((err) => console.warn("Could not refresh:", errorMessage(err)));
  };
  usePolling(Boolean(data?.some(isProcessing)), refresh);

  const remove = async (video: StudioVideo) => {
    if (!window.confirm(`Delete "${videoTitle(video)}" for good? Its comments and files are removed too.`)) return;
    try {
      await api.delete(`/videos/${video._id}`);
      setData((list) => list.filter((v) => v._id !== video._id));
      toast.success("Video deleted");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (loading) return <Spinner />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

  const active = FILTERS.find((f) => f.id === filter)!;
  const shown = (data ?? []).filter((v) => active.test(v) && videoTitle(v).toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="space-y-4">
      {uploading ? (
        <VideoUploader
          onUploaded={() => {
            setUploading(false);
            refresh();
          }}
        />
      ) : (
        <Button onClick={() => setUploading(true)}>
          <Upload className="h-4 w-4" /> New video
        </Button>
      )}

      {!data?.length ? (
        <EmptyState icon={Clapperboard} title="No videos yet" text="Upload your first video." />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div role="tablist" aria-label="Show" className="flex flex-wrap gap-1">
              {FILTERS.map((f) => (
                <Button key={f.id} role="tab" aria-selected={filter === f.id} size="sm" variant={filter === f.id ? "default" : "secondary"} onClick={() => setFilter(f.id)}>
                  {f.label} ({data.filter(f.test).length})
                </Button>
              ))}
            </div>
            <Input type="search" aria-label="Search your videos" placeholder="Search your videos" value={search} maxLength={100} onChange={(e) => setSearch(e.target.value)} className="max-w-xs" />
          </div>

          {shown.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No videos match.</p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {shown.map((video) => (
                <li key={video._id} className="flex flex-wrap items-center gap-3 p-3 sm:flex-nowrap">
                  <StudioThumbnail video={video} className="w-32 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <h2 className="line-clamp-2 text-sm font-medium">
                      <Link href={`/studio/${video._id}`}>{videoTitle(video)}</Link>
                    </h2>
                    <p className={`text-xs ${video.processing?.state === "failed" ? "text-red-500" : "text-muted-foreground"}`}>
                      <span>{statusLabel(video)}</span> • {timeAgo(publishedDate(video))}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {video.views ?? 0} views • {video.Like ?? 0} likes • {video.commentCount} comments
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon" aria-label={`Edit ${videoTitle(video)}`} asChild>
                      <Link href={`/studio/${video._id}`}>
                        <Pencil className="h-4 w-4" />
                      </Link>
                    </Button>
                    <Button variant="ghost" size="icon" aria-label={`Delete ${videoTitle(video)}`} onClick={() => remove(video)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

export default function Page() {
  return <StudioPage title="Channel content">{() => <Content />}</StudioPage>;
}
