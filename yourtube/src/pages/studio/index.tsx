import { Clapperboard, Pencil, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import CommunitySettings from "@/components/CommunitySettings";
import RequireAuth from "@/components/RequireAuth";
import { EmptyState, ErrorState, Spinner } from "@/components/states";
import { Button } from "@/components/ui/button";
import VideoUploader from "@/components/VideoUploader";
import { isProcessing, statusLabel, StudioThumbnail } from "@/components/VideoStatus";
import api, { errorMessage } from "@/lib/axiosinstance";
import { useApi } from "@/lib/useApi";
import { usePolling } from "@/lib/usePolling";
import { videoTitle } from "@/lib/video";
import type { StudioVideo, User } from "@/types";

function Studio({ user }: { user: User }) {
  const { data, error, loading, reload, setData } = useApi<StudioVideo[]>("/studio/videos");
  const [uploading, setUploading] = useState(false);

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

  if (!user.channelname) {
    return <EmptyState icon={Clapperboard} title="Create a channel first" text="Use the camera button at the top of the page." />;
  }
  if (loading) return <Spinner />;
  if (error) return <ErrorState message={error} onRetry={reload} />;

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
      <CommunitySettings />
      {!data?.length ? (
        <EmptyState icon={Clapperboard} title="No videos yet" text="Upload your first video." />
      ) : (
        <ul className="divide-y rounded-lg border">
          {data.map((video) => (
            <li key={video._id} className="flex flex-wrap items-center gap-3 p-3 sm:flex-nowrap">
              <StudioThumbnail video={video} className="w-32 shrink-0" />
              <div className="min-w-0 flex-1">
                <h2 className="line-clamp-2 text-sm font-medium">
                  <Link href={`/studio/${video._id}`}>{videoTitle(video)}</Link>
                </h2>
                <p className={`text-xs ${video.processing?.state === "failed" ? "text-red-500" : "text-muted-foreground"}`}>{statusLabel(video)}</p>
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
    </div>
  );
}

export default function Page() {
  return (
    <div className="max-w-5xl p-4 md:p-6">
      <h1 className="mb-6 text-2xl font-bold">Your videos</h1>
      <RequireAuth>{(user) => <Studio user={user} />}</RequireAuth>
    </div>
  );
}
