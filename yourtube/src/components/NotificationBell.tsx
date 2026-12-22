import { Bell } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/router";
import { useCallback, useEffect, useState } from "react";
import api, { errorMessage } from "@/lib/axiosinstance";
import { useNotifications } from "@/lib/NotificationContext";
import { describeNotification } from "@/lib/notifications";
import { timeAgo } from "@/lib/video";
import type { AppNotification } from "@/types";
import { Button } from "./ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "./ui/dropdown-menu";

export default function NotificationBell() {
  const router = useRouter();
  const { unread, setUnread, arrivals } = useNotifications();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api
      .get<{ items: AppNotification[] }>("/notifications", { params: { limit: 8 } })
      .then(({ data }) => {
        setItems(data.items);
        setError("");
      })
      .catch((err) => setError(errorMessage(err)));
  }, []);

  // Opening the list, or a new notification arriving while it is open, loads the latest.
  useEffect(() => {
    if (open) load();
  }, [open, arrivals, load]);

  const choose = async (n: AppNotification) => {
    if (!n.read) {
      setUnread((c) => Math.max(0, c - 1));
      api.post(`/notifications/${n._id}/read`).catch((err) => console.warn("Not marked as read:", errorMessage(err)));
    }
    router.push(describeNotification(n).href);
  };

  const readAll = async () => {
    try {
      await api.post("/notifications/read-all");
      setUnread(0);
      setItems((list) => list?.map((n) => ({ ...n, read: true })) ?? null);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
          <Bell className="h-5 w-5" />
          {unread > 0 && (
            <span aria-hidden="true" className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 max-w-[calc(100vw-1rem)]">
        <div className="flex items-center justify-between px-3 py-2">
          <p className="text-sm font-semibold">Notifications</p>
          <Button variant="ghost" size="sm" disabled={!unread} onClick={readAll}>
            Mark all as read
          </Button>
        </div>
        <DropdownMenuSeparator />
        {error ? (
          <p role="alert" className="p-3 text-sm text-red-500">{error}</p>
        ) : items === null ? (
          <p className="p-3 text-sm text-muted-foreground">Loading...</p>
        ) : items.length === 0 ? (
          <p className="p-3 text-sm text-muted-foreground">Nothing new yet.</p>
        ) : (
          items.map((n) => (
            <DropdownMenuItem key={n._id} onSelect={() => choose(n)} className="items-start gap-2">
              <span aria-hidden="true" className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? "bg-transparent" : "bg-blue-500"}`} />
              <span className="min-w-0">
                <span className="line-clamp-2 break-words text-sm">{describeNotification(n).text}</span>
                <span className="text-xs text-muted-foreground">{timeAgo(n.createdAt)}</span>
              </span>
            </DropdownMenuItem>
          ))
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/notifications" className="justify-center text-sm">See all and settings</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
