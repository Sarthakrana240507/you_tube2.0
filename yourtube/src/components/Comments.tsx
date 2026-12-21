import { MessageSquare, ThumbsDown, ThumbsUp } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import api, { errorMessage } from "@/lib/axiosinstance";
import { useAuth } from "@/lib/AuthContext";
import { assetUrl } from "@/lib/config";
import { useApi } from "@/lib/useApi";
import { timeAgo } from "@/lib/video";
import type { Comment } from "@/types";
import { EmptyState, ErrorState, Spinner } from "./states";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import { Button } from "./ui/button";
import { Textarea } from "./ui/textarea";

const ALLOWED = /^[\p{L}\p{M}\p{N}\s.,!?'-]+$/u;

const languages = [
  ["en", "English"],
  ["hi", "Hindi"],
  ["es", "Spanish"],
  ["fr", "French"],
  ["de", "German"],
  ["zh", "Chinese"],
  ["ja", "Japanese"],
  ["ru", "Russian"],
];

export default function Comments({ videoId, closed }: { videoId: string; closed?: boolean }) {
  const { user } = useAuth();
  const { data: comments, error, loading, reload, setData } = useApi<Comment[]>(`/comments/${videoId}`);
  const [text, setText] = useState("");
  const [posting, setPosting] = useState(false);
  const [lang, setLang] = useState("en");
  const [translations, setTranslations] = useState<Record<string, string>>({});

  if (loading) return <Spinner label="Loading comments" />;
  if (error || !comments) return <ErrorState message={error ?? "Comments unavailable"} onRetry={reload} />;

  const submit = async () => {
    if (!user || !text.trim()) return;
    if (!ALLOWED.test(text)) {
      toast.error("Comments cannot contain special characters (like @, #, $).");
      return;
    }
    setPosting(true);
    try {
      const { data } = await api.post<Comment>("/comments", { text, videoId });
      setData((list) => [data, ...list]);
      setText("");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setPosting(false);
    }
  };

  const vote = async (id: string, kind: "like" | "dislike") => {
    if (!user) {
      toast.info("Sign in to vote on comments");
      return;
    }
    try {
      const { data } = await api.post<{ removed: boolean; likes: number; dislikes: number }>(`/comments/${id}/${kind}`);
      setData((list) =>
        data.removed
          ? list.filter((c) => c._id !== id)
          : list.map((c) => (c._id === id ? { ...c, likes: data.likes, dislikes: data.dislikes } : c))
      );
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const toggleTranslation = async (comment: Comment) => {
    if (!user) {
      toast.info("Sign in to translate comments");
      return;
    }
    if (translations[comment._id]) {
      setTranslations(({ [comment._id]: _, ...rest }) => rest);
      return;
    }
    try {
      const { data } = await api.post<{ translatedText: string }>("/comments/translate", {
        text: comment.text,
        targetLang: lang,
      });
      setTranslations((all) => ({ ...all, [comment._id]: data.translatedText }));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">
          {comments.length} {comments.length === 1 ? "Comment" : "Comments"}
        </h2>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          Translate to
          <select className="rounded-md border bg-background p-1.5 text-foreground" value={lang} onChange={(e) => { setLang(e.target.value); setTranslations({}); }}>
            {languages.map(([code, name]) => (
              <option key={code} value={code}>{name}</option>
            ))}
          </select>
        </label>
      </div>

      {closed ? (
        <p className="rounded-xl bg-secondary p-4 text-center text-sm text-muted-foreground">
          The creator has turned off new comments.
        </p>
      ) : user ? (
        <div className="flex gap-3">
          <Avatar className="h-10 w-10">
            <AvatarImage src={assetUrl(user.image)} alt="" />
            <AvatarFallback>{user.name?.[0] || "U"}</AvatarFallback>
          </Avatar>
          <div className="flex-1 space-y-2">
            <Textarea
              aria-label="Add a comment"
              placeholder="Add a comment... (any language, no special characters)"
              value={text}
              maxLength={2000}
              onChange={(e) => setText(e.target.value)}
            />
            <div className="flex justify-end">
              <Button onClick={submit} disabled={!text.trim() || posting}>
                {posting ? "Posting..." : "Comment"}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <p className="rounded-xl bg-secondary p-4 text-center text-sm text-muted-foreground">
          Sign in to join the conversation.
        </p>
      )}

      {comments.length === 0 ? (
        <EmptyState icon={MessageSquare} title="No comments yet" text="Be the first to share your thoughts." />
      ) : (
        <ul className="space-y-5">
          {comments.map((comment) => {
            const author = comment.userId?.name || comment.userId?.channelname || "Deleted user";
            return (
              <li key={comment._id} className="flex gap-3">
                <Avatar className="h-10 w-10">
                  <AvatarImage src={assetUrl(comment.userId?.image)} alt="" />
                  <AvatarFallback>{author[0]}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="text-sm font-semibold text-foreground">{author}</span>
                    {timeAgo(comment.createdAt)}
                    {comment.city && comment.city !== "Unknown" && (
                      <span className="rounded-full bg-secondary px-2 py-0.5">📍 {comment.city}</span>
                    )}
                  </p>
                  <p className="break-words text-sm">{translations[comment._id] ?? comment.text}</p>
                  <div className="flex items-center gap-1 text-xs">
                    <Button size="sm" variant="ghost" aria-label="Like comment" onClick={() => vote(comment._id, "like")}>
                      <ThumbsUp className="h-4 w-4" /> {comment.likes}
                    </Button>
                    <Button size="sm" variant="ghost" aria-label="Dislike comment" onClick={() => vote(comment._id, "dislike")}>
                      <ThumbsDown className="h-4 w-4" /> {comment.dislikes}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => toggleTranslation(comment)}>
                      {translations[comment._id] ? "Show original" : "Translate"}
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
