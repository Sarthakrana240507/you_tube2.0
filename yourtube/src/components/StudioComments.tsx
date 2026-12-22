import { Pin, PinOff, Trash2 } from "lucide-react";
import { toast } from "sonner";
import api, { errorMessage } from "@/lib/axiosinstance";
import { useApi } from "@/lib/useApi";
import { timeAgo } from "@/lib/video";
import type { CommentPage } from "@/types";
import { ErrorState, Spinner } from "./states";
import { Button } from "./ui/button";

/** The comments on one of your videos, with pinning and removal. Replies are read on the watch page. */
export default function StudioComments({ videoId }: { videoId: string }) {
  const { data, error, loading, reload, setData } = useApi<CommentPage>(`/comments/${videoId}?sort=newest&limit=50`);

  const remove = async (id: string, hasReplies: boolean) => {
    if (!window.confirm(hasReplies ? "Delete this comment and its replies?" : "Delete this comment?")) return;
    try {
      await api.delete(`/comments/${id}`);
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const pin = async (id: string, pinned: boolean) => {
    try {
      await (pinned ? api.delete(`/comments/${id}/pin`) : api.put(`/comments/${id}/pin`));
      setData((page) => ({
        ...page,
        items: [...page.items.map((c) => ({ ...c, pinned: c._id === id ? !pinned : false }))].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))),
      }));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (loading) return <Spinner label="Loading comments" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data?.items.length) return <p className="text-sm text-muted-foreground">No comments yet.</p>;

  return (
    <ul className="divide-y rounded-lg border">
      {data.items.map((comment) => (
        <li key={comment._id} className="flex items-start gap-3 p-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">
              {comment.userId?.name || comment.userId?.channelname || "Deleted user"} • {timeAgo(comment.createdAt)}
              {comment.pinned && " • Pinned"}
              {comment.replyCount > 0 && ` • ${comment.replyCount} ${comment.replyCount === 1 ? "reply" : "replies"}`}
            </p>
            <p className="break-words text-sm">{comment.text}</p>
          </div>
          <Button variant="ghost" size="icon" aria-label={comment.pinned ? "Unpin comment" : "Pin comment"} onClick={() => pin(comment._id, Boolean(comment.pinned))}>
            {comment.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
          </Button>
          <Button variant="ghost" size="icon" aria-label="Delete comment" onClick={() => remove(comment._id, comment.replyCount > 0)}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </li>
      ))}
    </ul>
  );
}
