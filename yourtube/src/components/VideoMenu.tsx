import { Clock, Flag, ListPlus, MoreVertical, Share2, User } from "lucide-react";
import { useRouter } from "next/router";
import { useState } from "react";
import { toast } from "sonner";
import api, { errorMessage } from "@/lib/axiosinstance";
import { useAuth } from "@/lib/AuthContext";
import { videoTitle } from "@/lib/video";
import type { Video } from "@/types";
import PlaylistDialog from "./PlaylistDialog";
import ReportDialog from "./ReportDialog";
import { Button } from "./ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./ui/dropdown-menu";

async function share(video: Video) {
  const url = `${window.location.origin}/watch/${video._id}`;
  try {
    // Phones have a share sheet; on computers copying the link is what people expect.
    if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
      await navigator.share({ title: videoTitle(video), url });
    } else {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    }
  } catch (error) {
    if ((error as Error).name !== "AbortError") toast.error(`Could not share. The link is ${url}`);
  }
}

/** The "more options" menu of a video. `hideSave` where a Watch later button is already shown. */
export default function VideoMenu({ video, hideSave }: { video: Video; hideSave?: boolean }) {
  const { user } = useAuth();
  const router = useRouter();
  const [dialog, setDialog] = useState<"playlist" | "report" | null>(null);
  const [saved, setSaved] = useState(false);

  const signedIn = (action: string) => {
    if (user) return true;
    toast.info(`Sign in to ${action}`, {
      action: { label: "Sign in", onClick: () => router.push(`/login?next=${encodeURIComponent(router.asPath)}`) },
    });
    return false;
  };

  // The label has to say whether choosing it will save or remove.
  const checkSaved = (open: boolean) => {
    if (!open || !user || hideSave) return;
    api
      .get<{ saved: boolean }>(`/watch-later/${video._id}`)
      .then(({ data }) => setSaved(data.saved))
      .catch((error) => console.warn("Could not check Watch later:", errorMessage(error)));
  };

  const toggleSaved = async () => {
    if (!signedIn("save videos")) return;
    try {
      const { data } = await api.post<{ saved: boolean }>(`/watch-later/${video._id}`);
      setSaved(data.saved);
      toast.success(data.saved ? "Saved to Watch later" : "Removed from Watch later");
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <>
      <DropdownMenu modal={false} onOpenChange={checkSaved}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label={`Options for ${videoTitle(video)}`}>
            <MoreVertical className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {!hideSave && (
            <DropdownMenuItem onSelect={toggleSaved}>
              <Clock className="mr-2 h-4 w-4" /> {saved ? "Remove from Watch later" : "Save to Watch later"}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => signedIn("use playlists") && setDialog("playlist")}>
            <ListPlus className="mr-2 h-4 w-4" /> Add to playlist
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => share(video)}>
            <Share2 className="mr-2 h-4 w-4" /> Share
          </DropdownMenuItem>
          {video.uploader && (
            <DropdownMenuItem onSelect={() => router.push(`/channel/${video.uploader}`)}>
              <User className="mr-2 h-4 w-4" /> Go to channel
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => signedIn("report videos") && setDialog("report")}>
            <Flag className="mr-2 h-4 w-4" /> Report
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {dialog === "playlist" && <PlaylistDialog video={video} onClose={() => setDialog(null)} />}
      {dialog === "report" && <ReportDialog video={video} onClose={() => setDialog(null)} />}
    </>
  );
}
