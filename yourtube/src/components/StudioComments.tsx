import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import api, { errorMessage } from "@/lib/axiosinstance";
import { useApi } from "@/lib/useApi";
import { timeAgo } from "@/lib/video";
import type { Comment } from "@/types";
import { ErrorState, Spinner } from "./states";
import { Button } from "./ui/button";

/** The comments on one of your videos, with removal. */
export default function StudioComments({ videoId }: { videoId: string }) {
  const { data, error, loading, reload, setData } = useApi<Comment[]>(`/comments/${videoId}`);

  const remove = async (comment: Comment) => {
    if (!window.confirm("Delete this comment?")) return;
    try {
      await api.delete(`/comments/${comment._id}`);
      setData((list) => list.filter((c) => c._id !== comment._id));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (loading) return <Spinner label="Loading comments" />;
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data?.length) return <p className="text-sm text-muted-foreground">No comments yet.</p>;

  return (
    <ul className="divide-y rounded-lg border">
      {data.map((comment) => (
        <li key={comment._id} className="flex items-start gap-3 p-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">
              {comment.userId?.name || comment.userId?.channelname || "Deleted user"} • {timeAgo(comment.createdAt)}
            </p>
            <p className="break-words text-sm">{comment.text}</p>
          </div>
          <Button variant="ghost" size="icon" aria-label="Delete comment" onClick={() => remove(comment)}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </li>
      ))}
    </ul>
  );
}
