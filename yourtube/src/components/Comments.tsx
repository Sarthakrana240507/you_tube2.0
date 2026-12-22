import { EyeOff, Flag, MessageSquare, MoreVertical, Pencil, Pin, PinOff, ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import api, { errorMessage } from "@/lib/axiosinstance";
import { useAuth } from "@/lib/AuthContext";
import { assetUrl } from "@/lib/config";
import { timeAgo } from "@/lib/video";
import type { Comment, CommentPage } from "@/types";
import CommentReportDialog from "./CommentReportDialog";
import { EmptyState, ErrorState, Spinner } from "./states";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import { Button } from "./ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./ui/dropdown-menu";
import { Textarea } from "./ui/textarea";

const ALLOWED = /^[\p{L}\p{M}\p{N}\s.,!?'-]+$/u;
const REPLIES_PER_PAGE = 10;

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

interface Context {
  videoId: string;
  /** Who owns the video: they may pin comments, remove any and hide people. */
  ownerId?: string;
  closed?: boolean;
  lang: string;
  /** Called when the number of comments on the video changes. */
  onTotal: (change: number) => void;
  onPin: (id: string, pinned: boolean) => void;
  onHidden: () => void;
}

/** What a vote does to the counts, before the server has answered. */
function voted(comment: Comment, kind: "like" | "dislike"): Comment {
  let { likes, dislikes } = comment;
  if (comment.myVote === "like") likes -= 1;
  if (comment.myVote === "dislike") dislikes -= 1;
  const myVote = comment.myVote === kind ? null : kind;
  if (myVote === "like") likes += 1;
  if (myVote === "dislike") dislikes += 1;
  return { ...comment, likes, dislikes, myVote };
}

function Composer({
  label,
  initial = "",
  submitLabel,
  onSubmit,
  onCancel,
  autoFocus,
}: {
  label: string;
  initial?: string;
  submitLabel: string;
  onSubmit: (text: string) => Promise<void>;
  onCancel?: () => void;
  autoFocus?: boolean;
}) {
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);

  const send = async () => {
    if (!text.trim()) return;
    if (!ALLOWED.test(text)) {
      toast.error("Comments cannot contain special characters (like @, #, $).");
      return;
    }
    setBusy(true);
    try {
      await onSubmit(text.trim());
      setText("");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 space-y-2">
      <Textarea aria-label={label} placeholder={`${label}... (any language, no special characters)`} value={text} maxLength={2000} autoFocus={autoFocus} onChange={(e) => setText(e.target.value)} />
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button onClick={send} disabled={!text.trim() || busy}>
          {busy ? "Saving..." : submitLabel}
        </Button>
      </div>
    </div>
  );
}

function CommentItem({
  comment,
  ctx,
  onChange,
  onRemoved,
  onSibling,
}: {
  comment: Comment;
  ctx: Context;
  onChange: (comment: Comment) => void;
  /** After this comment (and its replies) were removed. */
  onRemoved: (comment: Comment, count: number) => void;
  /** A reply to a comment at the deepest level joins the replies of its parent. */
  onSibling?: (reply: Comment) => void;
}) {
  const { user } = useAuth();
  const [editing, setEditing] = useState(false);
  const [replying, setReplying] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [translation, setTranslation] = useState<string | null>(null);
  const [replies, setReplies] = useState<{ items: Comment[]; page: number; hasMore: boolean; open: boolean; loading: boolean; error?: string }>({
    items: [],
    page: 0,
    hasMore: false,
    open: false,
    loading: false,
  });

  const author = comment.userId?.name || comment.userId?.channelname || "Deleted user";
  const mine = Boolean(user && comment.userId?._id === user._id);
  const isOwner = Boolean(user && ctx.ownerId === user._id);
  const topLevel = !comment.parentId;
  const small = !topLevel;

  const loadReplies = async () => {
    const page = replies.page + 1;
    setReplies((r) => ({ ...r, open: true, loading: true, error: undefined }));
    try {
      const { data } = await api.get<CommentPage>(`/comments/${comment._id}/replies`, { params: { page, limit: REPLIES_PER_PAGE } });
      setReplies((r) => ({ ...r, items: [...r.items, ...data.items.filter((c) => !r.items.some((seen) => seen._id === c._id))], page, hasMore: data.hasMore, loading: false }));
    } catch (err) {
      setReplies((r) => ({ ...r, loading: false, error: errorMessage(err) }));
    }
  };

  const vote = async (kind: "like" | "dislike") => {
    if (!user) {
      toast.info("Sign in to vote on comments");
      return;
    }
    const before = comment;
    onChange(voted(comment, kind));
    try {
      const { data } = await api.post<{ removed: boolean; removedCount?: number; likes: number; dislikes: number; myVote: Comment["myVote"] }>(`/comments/${comment._id}/${kind}`);
      if (data.removed) onRemoved(comment, data.removedCount ?? 1);
      else onChange({ ...comment, likes: data.likes, dislikes: data.dislikes, myVote: data.myVote });
    } catch (err) {
      onChange(before);
      toast.error(errorMessage(err));
    }
  };

  const reply = async (text: string) => {
    const { data } = await api.post<Comment>("/comments", { text, videoId: ctx.videoId, parentId: comment._id });
    ctx.onTotal(1);
    setReplying(false);
    if (data.parentId === comment._id) {
      setReplies((r) => ({ ...r, items: [...r.items, data], open: true }));
      onChange({ ...comment, replyCount: comment.replyCount + 1 });
    } else {
      onSibling?.(data);
    }
  };

  const edit = async (text: string) => {
    const { data } = await api.patch<Comment>(`/comments/${comment._id}`, { text });
    onChange({ ...comment, text: data.text, editedAt: data.editedAt });
    setTranslation(null);
    setEditing(false);
  };

  const remove = async () => {
    const warning = comment.replyCount ? "Delete this comment and its replies?" : "Delete this comment?";
    if (!window.confirm(warning)) return;
    try {
      const { data } = await api.delete<{ removedCount: number }>(`/comments/${comment._id}`);
      onRemoved(comment, data.removedCount);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const pin = async () => {
    try {
      await (comment.pinned ? api.delete(`/comments/${comment._id}/pin`) : api.put(`/comments/${comment._id}/pin`));
      ctx.onPin(comment._id, !comment.pinned);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const hide = async () => {
    if (!comment.userId) return;
    if (!window.confirm(`Hide ${author} from your channel? Their comments disappear from your videos and they cannot comment again.`)) return;
    try {
      await api.put(`/community/hidden/${comment.userId._id}`);
      toast.success(`${author} is hidden from your channel`);
      ctx.onHidden();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const translate = async () => {
    if (!user) {
      toast.info("Sign in to translate comments");
      return;
    }
    if (translation) {
      setTranslation(null);
      return;
    }
    try {
      const { data } = await api.post<{ translatedText: string }>("/comments/translate", { text: comment.text, targetLang: ctx.lang });
      setTranslation(data.translatedText);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const changeReply = (updated: Comment) => setReplies((r) => ({ ...r, items: r.items.map((c) => (c._id === updated._id ? updated : c)) }));
  const removedReply = (gone: Comment, count: number) => {
    setReplies((r) => ({ ...r, items: r.items.filter((c) => c._id !== gone._id) }));
    onChange({ ...comment, replyCount: Math.max(0, comment.replyCount - 1) });
    ctx.onTotal(-count);
  };
  const siblingAdded = (added: Comment) => {
    setReplies((r) => ({ ...r, items: [...r.items, added], open: true }));
    onChange({ ...comment, replyCount: comment.replyCount + 1 });
  };

  const canReply = Boolean(user) && !ctx.closed;
  const hasMenu = Boolean(user);

  return (
    <li className="flex gap-3" data-comment-id={comment._id}>
      <Avatar className={small ? "h-8 w-8" : "h-10 w-10"}>
        <AvatarImage src={assetUrl(comment.userId?.image)} alt="" />
        <AvatarFallback>{author[0]}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1 space-y-1">
        {comment.pinned && (
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <Pin className="h-3 w-3" /> Pinned by the creator
          </p>
        )}
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span className={`text-sm font-semibold text-foreground ${comment.isCreator ? "rounded-full bg-secondary px-2 py-0.5" : ""}`}>{author}</span>
          {comment.isCreator && <span className="rounded-full bg-secondary px-2 py-0.5">Creator</span>}
          {timeAgo(comment.createdAt)}
          {comment.editedAt && <span>(edited)</span>}
          {comment.city && comment.city !== "Unknown" && <span className="rounded-full bg-secondary px-2 py-0.5">📍 {comment.city}</span>}
        </p>

        {editing ? (
          <Composer label="Edit your comment" initial={comment.text} submitLabel="Save" onSubmit={edit} onCancel={() => setEditing(false)} autoFocus />
        ) : (
          <p className="break-words text-sm">{translation ?? comment.text}</p>
        )}

        {!editing && (
          <div className="flex flex-wrap items-center gap-1 text-xs">
            <Button size="sm" variant="ghost" aria-label="Like comment" aria-pressed={comment.myVote === "like"} onClick={() => vote("like")}>
              <ThumbsUp className={`h-4 w-4 ${comment.myVote === "like" ? "fill-current" : ""}`} /> {comment.likes}
            </Button>
            <Button size="sm" variant="ghost" aria-label="Dislike comment" aria-pressed={comment.myVote === "dislike"} onClick={() => vote("dislike")}>
              <ThumbsDown className={`h-4 w-4 ${comment.myVote === "dislike" ? "fill-current" : ""}`} /> {comment.dislikes}
            </Button>
            {canReply && (
              <Button size="sm" variant="ghost" onClick={() => setReplying(!replying)}>
                Reply
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={translate}>
              {translation ? "Show original" : "Translate"}
            </Button>
            {hasMenu && (
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Comment actions">
                    <MoreVertical className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  {mine && (
                    <DropdownMenuItem onSelect={() => setEditing(true)}>
                      <Pencil className="mr-2 h-4 w-4" /> Edit
                    </DropdownMenuItem>
                  )}
                  {(mine || isOwner) && (
                    <DropdownMenuItem onSelect={remove}>
                      <Trash2 className="mr-2 h-4 w-4" /> Delete
                    </DropdownMenuItem>
                  )}
                  {isOwner && topLevel && (
                    <DropdownMenuItem onSelect={pin}>
                      {comment.pinned ? <PinOff className="mr-2 h-4 w-4" /> : <Pin className="mr-2 h-4 w-4" />}
                      {comment.pinned ? "Unpin" : "Pin"}
                    </DropdownMenuItem>
                  )}
                  {isOwner && !mine && comment.userId && (
                    <DropdownMenuItem onSelect={hide}>
                      <EyeOff className="mr-2 h-4 w-4" /> Hide user from channel
                    </DropdownMenuItem>
                  )}
                  {!mine && (
                    <DropdownMenuItem onSelect={() => setReporting(true)}>
                      <Flag className="mr-2 h-4 w-4" /> Report
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        )}

        {replying && (
          <div className="flex gap-3 pt-1">
            <Composer label="Add a reply" submitLabel="Post reply" onSubmit={reply} onCancel={() => setReplying(false)} autoFocus />
          </div>
        )}

        {comment.replyCount > 0 && !replies.open && (
          <Button size="sm" variant="ghost" className="text-blue-500" onClick={loadReplies}>
            View {comment.replyCount} {comment.replyCount === 1 ? "reply" : "replies"}
          </Button>
        )}
        {replies.open && (
          <div className="space-y-3 pt-2">
            {replies.items.length > 0 && (
              <ul className="space-y-4">
                {replies.items.map((child) => (
                  <CommentItem key={child._id} comment={child} ctx={ctx} onChange={changeReply} onRemoved={removedReply} onSibling={siblingAdded} />
                ))}
              </ul>
            )}
            {replies.loading && <Spinner label="Loading replies" />}
            {replies.error && (
              <p role="alert" className="text-sm text-red-500">
                {replies.error}
              </p>
            )}
            {replies.hasMore && !replies.loading && (
              <Button size="sm" variant="ghost" className="text-blue-500" onClick={loadReplies}>
                Show more replies
              </Button>
            )}
          </div>
        )}
      </div>
      {reporting && <CommentReportDialog comment={comment} onClose={() => setReporting(false)} />}
    </li>
  );
}

interface State {
  key: string | null;
  items: Comment[];
  page: number;
  hasMore: boolean;
  total: number;
  before?: string;
  error?: string;
}

export default function Comments({ videoId, ownerId, closed }: { videoId: string; ownerId?: string; closed?: boolean }) {
  const { user } = useAuth();
  const [sort, setSort] = useState<"top" | "newest">("top");
  const [lang, setLang] = useState("en");
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>({ key: null, items: [], page: 0, hasMore: false, total: 0 });
  const [loadingMore, setLoadingMore] = useState(false);
  const key = `${videoId}|${sort}|${attempt}|${user?._id ?? ""}`;

  useEffect(() => {
    let active = true;
    api
      .get<CommentPage>(`/comments/${videoId}`, { params: { sort, limit: 20 } })
      .then(({ data }) => active && setState({ key, items: data.items, page: data.page, hasMore: data.hasMore, total: data.total ?? 0, before: data.before }))
      .catch((err) => active && setState({ key, items: [], page: 0, hasMore: false, total: 0, error: errorMessage(err) }));
    return () => {
      active = false;
    };
  }, [videoId, sort, key]);

  const current = state.key === key;
  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const { data } = await api.get<CommentPage>(`/comments/${videoId}`, { params: { sort, limit: 20, page: state.page + 1, before: state.before } });
      setState((s) => ({ ...s, items: [...s.items, ...data.items.filter((c) => !s.items.some((seen) => seen._id === c._id))], page: data.page, hasMore: data.hasMore }));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoadingMore(false);
    }
  };

  const post = async (text: string) => {
    const { data } = await api.post<Comment>("/comments", { text, videoId });
    // New comments appear below the pinned one.
    setState((s) => {
      const pinned = s.items.filter((c) => c.pinned).length;
      return { ...s, items: [...s.items.slice(0, pinned), data, ...s.items.slice(pinned)], total: s.total + 1 };
    });
  };

  const ctx: Context = {
    videoId,
    ownerId,
    closed,
    lang,
    onTotal: (change) => setState((s) => ({ ...s, total: Math.max(0, s.total + change) })),
    onPin: (id, pinned) =>
      setState((s) => {
        const items = s.items.map((c) => ({ ...c, pinned: c._id === id ? pinned : false }));
        return { ...s, items: [...items.filter((c) => c.pinned), ...items.filter((c) => !c.pinned)] };
      }),
    onHidden: reload,
  };

  if (!current) return <Spinner label="Loading comments" />;
  if (state.error) return <ErrorState message={state.error} onRetry={reload} />;

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">
          {state.total} {state.total === 1 ? "Comment" : "Comments"}
        </h2>
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <label className="flex items-center gap-2">
            Sort by
            <select aria-label="Sort comments" className="rounded-md border bg-background p-1.5 text-foreground" value={sort} onChange={(e) => setSort(e.target.value as "top" | "newest")}>
              <option value="top">Top comments</option>
              <option value="newest">Newest first</option>
            </select>
          </label>
          <label className="flex items-center gap-2">
            Translate to
            <select className="rounded-md border bg-background p-1.5 text-foreground" value={lang} onChange={(e) => setLang(e.target.value)}>
              {languages.map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {closed ? (
        <p className="rounded-xl bg-secondary p-4 text-center text-sm text-muted-foreground">The creator has turned off new comments.</p>
      ) : user ? (
        <div className="flex gap-3">
          <Avatar className="h-10 w-10">
            <AvatarImage src={assetUrl(user.image)} alt="" />
            <AvatarFallback>{user.name?.[0] || "U"}</AvatarFallback>
          </Avatar>
          <Composer label="Add a comment" submitLabel="Comment" onSubmit={post} />
        </div>
      ) : (
        <p className="rounded-xl bg-secondary p-4 text-center text-sm text-muted-foreground">Sign in to join the conversation.</p>
      )}

      {state.items.length === 0 ? (
        <EmptyState icon={MessageSquare} title="No comments yet" text="Be the first to share your thoughts." />
      ) : (
        <ul className="space-y-5">
          {state.items.map((comment) => (
            <CommentItem
              key={comment._id}
              comment={comment}
              ctx={ctx}
              onChange={(updated) => setState((s) => ({ ...s, items: s.items.map((c) => (c._id === updated._id ? updated : c)) }))}
              onRemoved={(gone, count) => {
                setState((s) => ({ ...s, items: s.items.filter((c) => c._id !== gone._id) }));
                ctx.onTotal(-count);
              }}
            />
          ))}
        </ul>
      )}

      {state.hasMore && (
        <div className="flex justify-center">
          <Button variant="outline" onClick={loadMore} disabled={loadingMore}>
            {loadingMore ? "Loading..." : "Load more comments"}
          </Button>
        </div>
      )}
    </section>
  );
}
