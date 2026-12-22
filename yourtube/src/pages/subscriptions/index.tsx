import { Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import RequireAuth from "@/components/RequireAuth";
import { EmptyState, ErrorState, Spinner } from "@/components/states";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import VerifiedBadge from "@/components/VerifiedBadge";
import VideoFeed from "@/components/VideoFeed";
import api, { errorMessage } from "@/lib/axiosinstance";
import { assetUrl } from "@/lib/config";
import { useApi } from "@/lib/useApi";
import type { SubscribedChannel } from "@/types";

function Content() {
  const { data, error, loading, reload, setData } = useApi<SubscribedChannel[]>("/subscriptions");
  const [tab, setTab] = useState<"videos" | "channels">("videos");

  const unsubscribe = async (channel: SubscribedChannel) => {
    try {
      await api.delete(`/subscriptions/${channel._id}`);
      setData((list) => list.filter((c) => c._id !== channel._id));
      toast.success(`Unsubscribed from ${channel.name}`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorState message={error ?? "Subscriptions unavailable"} onRetry={reload} />;
  if (data.length === 0) {
    return (
      <EmptyState icon={Users} title="No subscriptions yet" text="Subscribe to channels and their new videos will appear here.">
        <Button asChild><Link href="/explore">Find channels to follow</Link></Button>
      </EmptyState>
    );
  }

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Subscriptions" className="flex gap-2">
        {([["videos", "Latest videos"], ["channels", `Channels (${data.length})`]] as const).map(([value, label]) => (
          <Button key={value} role="tab" aria-selected={tab === value} variant={tab === value ? "default" : "secondary"} size="sm" onClick={() => setTab(value)}>
            {label}
          </Button>
        ))}
      </div>

      {tab === "videos" ? (
        <VideoFeed url="/subscriptions/feed" emptyTitle="Nothing new yet" emptyText="The channels you follow have not published a video yet." />
      ) : (
        <ul className="divide-y rounded-lg border">
          {data.map((channel) => (
            <li key={channel._id} className="flex items-center gap-3 p-3">
              <Avatar className="h-12 w-12">
                <AvatarImage src={assetUrl(channel.image)} alt="" />
                <AvatarFallback>{channel.name[0]}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <Link href={`/channel/${channel._id}`} className="flex items-center gap-1 font-medium hover:underline">
                  <span className="truncate">{channel.name}</span>
                  {channel.verified && <VerifiedBadge />}
                </Link>
                <p className="text-xs text-muted-foreground">
                  {channel.subscribers} {channel.subscribers === 1 ? "subscriber" : "subscribers"}
                </p>
              </div>
              <Button variant="secondary" size="sm" aria-label={`Unsubscribe from ${channel.name}`} onClick={() => unsubscribe(channel)}>
                Unsubscribe
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Page() {
  return (
    <div className="max-w-6xl p-4 md:p-6">
      <h1 className="mb-6 text-2xl font-bold">Subscriptions</h1>
      <RequireAuth>{() => <Content />}</RequireAuth>
    </div>
  );
}
