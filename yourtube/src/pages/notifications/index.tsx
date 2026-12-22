import { Bell, Check, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import RequireAuth from "@/components/RequireAuth";
import { EmptyState, ErrorState, Spinner } from "@/components/states";
import { Button } from "@/components/ui/button";
import api, { errorMessage } from "@/lib/axiosinstance";
import { useNotifications } from "@/lib/NotificationContext";
import { describeNotification } from "@/lib/notifications";
import { useApi } from "@/lib/useApi";
import { timeAgo } from "@/lib/video";
import type { AppNotification, NotificationPrefs } from "@/types";

const PREFERENCES: [keyof NotificationPrefs, string][] = [
  ["subscribers", "New subscribers"],
  ["comments", "Comments on my videos"],
  ["replies", "Replies to my comments"],
  ["videos", "New videos from channels I subscribe to"],
  ["likes", "Likes on my videos"],
];

function Preferences() {
  const { data, error, loading, setData } = useApi<NotificationPrefs>("/notifications/preferences");

  const change = async (key: keyof NotificationPrefs, value: boolean) => {
    setData((prefs) => ({ ...prefs, [key]: value }));
    try {
      await api.put("/notifications/preferences", { [key]: value });
    } catch (err) {
      setData((prefs) => ({ ...prefs, [key]: !value }));
      toast.error(errorMessage(err));
    }
  };

  if (loading) return <Spinner />;
  if (error || !data) return <p role="alert" className="text-sm text-red-500">{error ?? "Settings unavailable"}</p>;

  return (
    <fieldset className="space-y-2 rounded-lg border p-4">
      <legend className="px-1 text-sm font-semibold">Tell me about</legend>
      {PREFERENCES.map(([key, label]) => (
        <label key={key} className="flex cursor-pointer items-center gap-3 text-sm">
          <input type="checkbox" checked={data[key]} onChange={(e) => change(key, e.target.checked)} />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

function List() {
  const router = useRouter();
  const { setUnread, arrivals } = useNotifications();
  const [state, setState] = useState<{ items: AppNotification[]; page: number; hasMore: boolean; loaded: boolean; error?: string }>({ items: [], page: 0, hasMore: false, loaded: false });
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .get<{ items: AppNotification[]; unread: number; page: number; hasMore: boolean }>("/notifications", { params: { limit: 20 } })
      .then(({ data }) => {
        if (!active) return;
        setState({ items: data.items, page: 1, hasMore: data.hasMore, loaded: true });
        setUnread(data.unread);
      })
      .catch((err) => active && setState((s) => ({ ...s, loaded: true, error: errorMessage(err) })));
    return () => {
      active = false;
    };
    // A new notification while this page is open starts the list again.
  }, [arrivals, setUnread]);

  const loadMore = useCallback(async () => {
    setLoadingMore(true);
    try {
      const { data } = await api.get<{ items: AppNotification[]; hasMore: boolean }>("/notifications", { params: { limit: 20, page: state.page + 1 } });
      setState((s) => ({ ...s, items: [...s.items, ...data.items.filter((n) => !s.items.some((seen) => seen._id === n._id))], page: s.page + 1, hasMore: data.hasMore }));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLoadingMore(false);
    }
  }, [state.page]);

  const markRead = async (n: AppNotification) => {
    if (n.read) return;
    setState((s) => ({ ...s, items: s.items.map((x) => (x._id === n._id ? { ...x, read: true } : x)) }));
    setUnread((c) => Math.max(0, c - 1));
    try {
      await api.post(`/notifications/${n._id}/read`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const readAll = async () => {
    try {
      await api.post("/notifications/read-all");
      setState((s) => ({ ...s, items: s.items.map((x) => ({ ...x, read: true })) }));
      setUnread(0);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const remove = async (n: AppNotification) => {
    try {
      await api.delete(`/notifications/${n._id}`);
      setState((s) => ({ ...s, items: s.items.filter((x) => x._id !== n._id) }));
      if (!n.read) setUnread((c) => Math.max(0, c - 1));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const clear = async () => {
    if (!window.confirm("Delete all notifications?")) return;
    try {
      await api.delete("/notifications");
      setState((s) => ({ ...s, items: [], hasMore: false }));
      setUnread(0);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (!state.loaded) return <Spinner />;
  if (state.error) return <ErrorState message={state.error} onRetry={() => router.reload()} />;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={readAll} disabled={!state.items.some((n) => !n.read)}>
          <Check className="h-4 w-4" /> Mark all as read
        </Button>
        <Button variant="secondary" size="sm" onClick={clear} disabled={!state.items.length}>
          <Trash2 className="h-4 w-4" /> Delete all
        </Button>
      </div>
      {state.items.length === 0 ? (
        <EmptyState icon={Bell} title="No notifications" text="New subscribers, comments, replies and videos from your channels show up here." />
      ) : (
        <ul className="divide-y rounded-lg border">
          {state.items.map((n) => {
            const { text, href } = describeNotification(n);
            return (
              <li key={n._id} className={`flex items-start gap-3 p-3 ${n.read ? "" : "bg-secondary/60"}`} data-unread={!n.read}>
                <span aria-hidden="true" className={`mt-2 h-2 w-2 shrink-0 rounded-full ${n.read ? "bg-transparent" : "bg-blue-500"}`} />
                <div className="min-w-0 flex-1">
                  <Link href={href} onClick={() => markRead(n)} className="line-clamp-3 break-words text-sm hover:underline">{text}</Link>
                  <p className="text-xs text-muted-foreground">{timeAgo(n.createdAt)}{n.read ? "" : " • New"}</p>
                </div>
                {!n.read && (
                  <Button variant="ghost" size="icon" aria-label="Mark as read" onClick={() => markRead(n)}>
                    <Check className="h-4 w-4" />
                  </Button>
                )}
                <Button variant="ghost" size="icon" aria-label="Delete notification" onClick={() => remove(n)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {state.hasMore && (
        <div className="flex justify-center">
          <Button variant="outline" onClick={loadMore} disabled={loadingMore}>{loadingMore ? "Loading..." : "Load more"}</Button>
        </div>
      )}
    </div>
  );
}

export default function Page() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 md:p-6">
      <h1 className="text-2xl font-bold">Notifications</h1>
      <RequireAuth>
        {() => (
          <>
            <List />
            <Preferences />
          </>
        )}
      </RequireAuth>
    </div>
  );
}
