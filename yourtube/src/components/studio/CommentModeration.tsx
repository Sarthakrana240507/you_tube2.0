import { EyeOff, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ErrorState, Spinner } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import api, { errorMessage } from "@/lib/axiosinstance";
import { timeAgo } from "@/lib/video";
import type { ChannelComment, Page } from "@/types";

const REASONS: Record<string, string> = {
  spam: "Spam",
  harassment: "Harassment",
  hate: "Hateful",
  violence: "Violent",
  sexual: "Sexual",
  copyright: "Copyright",
  misleading: "Misleading",
  other: "Other",
};

/** Comments on all your videos. `reported` shows only those people have reported. */
export default function CommentModeration({ reported }: { reported?: boolean }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [state, setState] = useState<{ items: ChannelComment[]; page: number; hasMore: boolean; loaded: boolean; error?: string }>({ items: [], page: 1, hasMore: false, loaded: false });
  const [attempt, setAttempt] = useState(0);
  const [more, setMore] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .get<Page<ChannelComment>>("/studio/comments", { params: { filter: reported ? "reported" : "all", q: query || undefined, limit: 20 } })
      .then(({ data }) => active && setState({ items: data.items, page: 1, hasMore: data.hasMore, loaded: true }))
      .catch((err) => active && setState({ items: [], page: 1, hasMore: false, loaded: true, error: errorMessage(err) }));
    return () => {
      active = false;
    };
  }, [reported, query, attempt]);

  const loadMore = useCallback(async () => {
    setMore(true);
    try {
      const { data } = await api.get<Page<ChannelComment>>("/studio/comments", { params: { filter: reported ? "reported" : "all", q: query || undefined, limit: 20, page: state.page + 1 } });
      setState((s) => ({ ...s, items: [...s.items, ...data.items.filter((c) => !s.items.some((seen) => seen._id === c._id))], page: s.page + 1, hasMore: data.hasMore }));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setMore(false);
    }
  }, [reported, query, state.page]);

  const remove = async (c: ChannelComment) => {
    if (!window.confirm(c.replyCount ? "Delete this comment and its replies?" : "Delete this comment?")) return;
    try {
      await api.delete(`/comments/${c._id}`);
      setAttempt((n) => n + 1);
      toast.success("Comment deleted");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const keep = async (c: ChannelComment) => {
    try {
      await api.post(`/studio/comments/${c._id}/dismiss-reports`);
      setState((s) => ({ ...s, items: s.items.filter((x) => x._id !== c._id) }));
      toast.success("Reports dismissed. The comment stays.");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const hide = async (c: ChannelComment) => {
    const name = c.userId?.name || c.userId?.channelname || "this person";
    if (!c.userId || !window.confirm(`Hide ${name} from your channel? Their comments disappear from your videos.`)) return;
    try {
      await api.put(`/community/hidden/${c.userId._id}`);
      setAttempt((n) => n + 1);
      toast.success(`${name} is hidden`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className="space-y-3">
      {!reported && (
        <form
          role="search"
          className="flex max-w-md gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(search.trim());
          }}
        >
          <Input type="search" aria-label="Search comments" placeholder="Search comments" value={search} maxLength={100} onChange={(e) => setSearch(e.target.value)} />
          <Button type="submit" variant="secondary">Search</Button>
        </form>
      )}

      {!state.loaded ? (
        <Spinner />
      ) : state.error ? (
        <ErrorState message={state.error} onRetry={() => setAttempt((n) => n + 1)} />
      ) : state.items.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{reported ? "No reported comments. Reports from viewers appear here." : query ? "No comments match." : "No comments yet."}</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {state.items.map((c) => (
            <li key={c._id} className="space-y-2 p-3">
              <p className="text-xs text-muted-foreground">
                {c.userId?.name || c.userId?.channelname || "Deleted user"} on{" "}
                {c.video ? <Link href={`/watch/${c.video._id}`} className="hover:underline">{c.video.title}</Link> : "a video"} • {timeAgo(c.createdAt)}
                {c.parentId ? " • reply" : ""}
              </p>
              <p className="break-words text-sm">{c.text}</p>
              {c.reports.count > 0 && (
                <p className="text-xs text-red-500">
                  Reported {c.reports.count} {c.reports.count === 1 ? "time" : "times"}: {c.reports.reasons.map((r) => REASONS[r] ?? r).join(", ")}
                </p>
              )}
              <div className="flex flex-wrap gap-1">
                <Button size="sm" variant="outline" onClick={() => remove(c)}><Trash2 className="h-4 w-4" /> Delete</Button>
                {c.reports.count > 0 && <Button size="sm" variant="outline" onClick={() => keep(c)}>Keep and dismiss reports</Button>}
                {c.userId && <Button size="sm" variant="outline" onClick={() => hide(c)}><EyeOff className="h-4 w-4" /> Hide user</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {state.hasMore && (
        <div className="flex justify-center">
          <Button variant="outline" onClick={loadMore} disabled={more}>{more ? "Loading..." : "Load more"}</Button>
        </div>
      )}
    </div>
  );
}
