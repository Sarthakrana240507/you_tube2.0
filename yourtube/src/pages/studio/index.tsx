import Link from "next/link";
import { Upload } from "lucide-react";
import Chart from "@/components/studio/Chart";
import StatCard from "@/components/studio/StatCard";
import StudioPage from "@/components/studio/StudioPage";
import { ErrorState, Spinner } from "@/components/states";
import { Button } from "@/components/ui/button";
import { compact, formatWatchTime } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import { timeAgo, videoTitle } from "@/lib/video";
import type { ActivityItem, Analytics, ChannelComment, Page } from "@/types";

const describe = (item: ActivityItem) => {
  const who = item.actor?.name || "Someone";
  const video = item.video?.title ? `“${item.video.title}”` : "a video";
  if (item.type === "subscriber") return `${who} subscribed`;
  if (item.type === "like") return `${who} liked ${video}`;
  return `${who} ${item.type === "reply" ? "replied on" : "commented on"} ${video}`;
};

function Dashboard() {
  const stats = useApi<Analytics>("/studio/analytics?range=28");
  const comments = useApi<Page<ChannelComment>>("/studio/comments?limit=5");
  const activity = useApi<ActivityItem[]>("/studio/activity?limit=8");

  if (stats.loading) return <Spinner />;
  if (stats.error || !stats.data) return <ErrorState message={stats.error ?? "Numbers unavailable"} onRetry={stats.reload} />;
  const { totals, previous, channel, days, topVideos } = stats.data;
  const best = topVideos[0];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap gap-2">
        <Button asChild><Link href="/studio/content?new=1"><Upload className="h-4 w-4" /> Upload video</Link></Button>
        <Button variant="outline" asChild><Link href="/studio/analytics">See all analytics</Link></Button>
      </div>

      <section aria-labelledby="channel-heading" className="space-y-3">
        <h2 id="channel-heading" className="font-semibold">Your channel</h2>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Subscribers" value={compact(channel?.subscribers ?? 0)} />
          <StatCard label="Published videos" value={String(channel?.published ?? 0)} note={channel && channel.all > channel.published ? `${channel.all} in total` : undefined} />
          <StatCard label="Total views" value={compact(channel?.views ?? 0)} />
          <StatCard label="Total watch time" value={formatWatchTime(channel?.watchSeconds ?? 0)} />
        </dl>
      </section>

      <section aria-labelledby="recent-heading" className="space-y-3">
        <h2 id="recent-heading" className="font-semibold">Last 28 days</h2>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Views" value={totals.views.toLocaleString()} now={totals.views} before={previous.views} />
          <StatCard label="Watch time" value={formatWatchTime(totals.watchSeconds)} now={totals.watchSeconds} before={previous.watchSeconds} />
          <StatCard label="New subscribers" value={totals.newSubscribers.toLocaleString()} now={totals.newSubscribers} before={previous.newSubscribers} />
          <StatCard label="Average view duration" value={totals.averageViewDuration ? formatWatchTime(totals.averageViewDuration) : "–"} />
        </dl>
        <div className="rounded-lg border p-4">
          <Chart title="Views per day" points={days.map((d) => ({ label: d.date, value: d.views }))} />
        </div>
        {best && (
          <p className="text-sm text-muted-foreground">
            Most watched: <Link href={`/studio/${best._id}`} className="font-medium text-foreground hover:underline">{videoTitle(best)}</Link> with {best.periodViews.toLocaleString()} {best.periodViews === 1 ? "view" : "views"}.
          </p>
        )}
        {stats.data.recordedSince === null && totals.views === 0 && (
          <p className="text-sm text-muted-foreground">No views have been recorded yet. They appear here as people watch your videos.</p>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="comments-heading" className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 id="comments-heading" className="font-semibold">Latest comments</h2>
            <Link href="/studio/comments" className="text-sm text-blue-500 hover:underline">Manage</Link>
          </div>
          {comments.loading ? (
            <Spinner />
          ) : !comments.data?.items.length ? (
            <p className="text-sm text-muted-foreground">No comments yet.</p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {comments.data.items.map((c) => (
                <li key={c._id} className="p-3 text-sm">
                  <p className="text-xs text-muted-foreground">
                    {c.userId?.name || c.userId?.channelname || "Deleted user"} on{" "}
                    {c.video ? <Link href={`/watch/${c.video._id}`} className="hover:underline">{c.video.title}</Link> : "a video"} • {timeAgo(c.createdAt)}
                  </p>
                  <p className="line-clamp-2 break-words">{c.text}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="activity-heading" className="space-y-2">
          <h2 id="activity-heading" className="font-semibold">Recent activity</h2>
          {activity.loading ? (
            <Spinner />
          ) : !activity.data?.length ? (
            <p className="text-sm text-muted-foreground">Nothing yet. New subscribers, likes and comments show up here.</p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {activity.data.map((item, i) => (
                <li key={`${item.type}-${item.at}-${i}`} className="flex justify-between gap-3 p-3 text-sm">
                  <span className="min-w-0 break-words">{describe(item)}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(item.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

export default function Page() {
  return <StudioPage title="Channel dashboard">{() => <Dashboard />}</StudioPage>;
}
