import { useState } from "react";
import CommunitySettings from "@/components/CommunitySettings";
import CommentModeration from "@/components/studio/CommentModeration";
import StudioPage from "@/components/studio/StudioPage";
import { ErrorState, Spinner } from "@/components/states";
import { Button } from "@/components/ui/button";
import { useApi } from "@/lib/useApi";
import { timeAgo } from "@/lib/video";
import type { ActivityItem } from "@/types";

const TABS = [
  { id: "all", label: "Comments" },
  { id: "reported", label: "Reported" },
  { id: "activity", label: "Interactions" },
  { id: "settings", label: "Settings" },
] as const;

function Interactions() {
  const { data, error, loading, reload } = useApi<ActivityItem[]>("/studio/activity?limit=30");
  if (loading) return <Spinner />;
  if (error || !data) return <ErrorState message={error ?? "Activity unavailable"} onRetry={reload} />;
  if (!data.length) return <p className="py-6 text-center text-sm text-muted-foreground">Nothing yet. New subscribers, likes and comments show up here.</p>;
  const label = { subscriber: "subscribed to your channel", like: "liked", comment: "commented on", reply: "replied on" } as const;
  return (
    <ul className="divide-y rounded-lg border">
      {data.map((item, i) => (
        <li key={`${item.type}-${item.at}-${i}`} className="p-3 text-sm">
          <p>
            <span className="font-medium">{item.actor?.name || "Someone"}</span> {label[item.type]}
            {item.video?.title ? ` “${item.video.title}”` : ""}
            <span className="text-xs text-muted-foreground"> • {timeAgo(item.at)}</span>
          </p>
          {item.text && <p className="line-clamp-2 break-words text-muted-foreground">{item.text}</p>}
        </li>
      ))}
    </ul>
  );
}

function Community() {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("all");
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Community" className="flex flex-wrap gap-1">
        {TABS.map((t) => (
          <Button key={t.id} role="tab" aria-selected={tab === t.id} size="sm" variant={tab === t.id ? "default" : "secondary"} onClick={() => setTab(t.id)}>
            {t.label}
          </Button>
        ))}
      </div>
      {tab === "all" && <CommentModeration />}
      {tab === "reported" && <CommentModeration reported />}
      {tab === "activity" && <Interactions />}
      {tab === "settings" && <CommunitySettings />}
    </div>
  );
}

export default function Page() {
  return <StudioPage title="Community">{() => <Community />}</StudioPage>;
}
