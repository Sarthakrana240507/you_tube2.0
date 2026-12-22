import Link from "next/link";
import { useState } from "react";
import { ErrorState, Spinner } from "@/components/states";
import { Button } from "@/components/ui/button";
import { formatWatchTime } from "@/lib/format";
import { useApi } from "@/lib/useApi";
import { videoTitle } from "@/lib/video";
import type { Analytics, AnalyticsDay } from "@/types";
import Chart from "./Chart";
import StatCard from "./StatCard";

export const RANGES = [7, 28, 90, 365] as const;

const METRICS: { id: keyof Omit<AnalyticsDay, "date">; label: string; format?: (n: number) => string; channelOnly?: boolean }[] = [
  { id: "views", label: "Views" },
  { id: "watchSeconds", label: "Watch time", format: formatWatchTime },
  { id: "newSubscribers", label: "New subscribers", channelOnly: true },
  { id: "likes", label: "Likes" },
  { id: "comments", label: "Comments" },
];

const SOURCE_LABELS: Record<string, string> = {
  home: "Home and Explore",
  search: "Search",
  subscriptions: "Subscriptions",
  related: "Suggested videos",
  channel: "Channel pages",
  library: "Library (history, playlists, liked)",
  external: "Other websites",
  direct: "Direct or unknown",
};

/** The numbers for a channel, or for one video when `videoId` is given. */
export default function AnalyticsView({ videoId, compact }: { videoId?: string; compact?: boolean }) {
  const [range, setRange] = useState<(typeof RANGES)[number]>(28);
  const [metric, setMetric] = useState<(typeof METRICS)[number]["id"]>("views");
  const { data, error, loading, reload } = useApi<Analytics>(`/studio/analytics?range=${range}${videoId ? `&videoId=${videoId}` : ""}`);

  const shownMetrics = METRICS.filter((m) => !(videoId && m.channelOnly));
  const active = shownMetrics.find((m) => m.id === metric) ?? shownMetrics[0];

  return (
    <div className="space-y-6">
      <div role="radiogroup" aria-label="Period" className="flex flex-wrap gap-1">
        {RANGES.map((n) => (
          <Button key={n} role="radio" aria-checked={range === n} size="sm" variant={range === n ? "default" : "secondary"} onClick={() => setRange(n)}>
            {n === 365 ? "Last year" : `Last ${n} days`}
          </Button>
        ))}
      </div>

      {loading ? (
        <Spinner />
      ) : error || !data ? (
        <ErrorState message={error ?? "Numbers unavailable"} onRetry={reload} />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Views" value={data.totals.views.toLocaleString()} now={data.totals.views} before={data.previous.views} />
            <StatCard label="Watch time" value={formatWatchTime(data.totals.watchSeconds)} now={data.totals.watchSeconds} before={data.previous.watchSeconds} />
            <StatCard label="Average view duration" value={data.totals.averageViewDuration ? formatWatchTime(data.totals.averageViewDuration) : "–"} note="Watch time divided by views" />
            {!videoId && <StatCard label="New subscribers" value={data.totals.newSubscribers.toLocaleString()} now={data.totals.newSubscribers} before={data.previous.newSubscribers} note="Still subscribed" />}
          </dl>

          <section aria-label="Over time" className="space-y-3 rounded-lg border p-4">
            <div role="tablist" aria-label="Measure" className="flex flex-wrap gap-1">
              {shownMetrics.map((m) => (
                <Button key={m.id} role="tab" aria-selected={active.id === m.id} size="sm" variant={active.id === m.id ? "default" : "secondary"} onClick={() => setMetric(m.id)}>
                  {m.label}
                </Button>
              ))}
            </div>
            <Chart title={active.label} format={active.format} points={data.days.map((d) => ({ label: d.date, value: d[active.id] }))} />
            {data.recordedSince && (
              <p className="text-xs text-muted-foreground">Views and watch time are recorded from {new Date(data.recordedSince).toLocaleDateString()}. Earlier days show 0 because nothing was kept then.</p>
            )}
            {!data.recordedSince && <p className="text-xs text-muted-foreground">No views have been recorded yet.</p>}
          </section>

          {!compact && (
            <>
              <section aria-labelledby="engagement-heading" className="space-y-3">
                <h2 id="engagement-heading" className="font-semibold">Audience engagement</h2>
                <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <StatCard label="Likes" value={data.totals.likes.toLocaleString()} now={data.totals.likes} before={data.previous.likes} />
                  <StatCard label="Dislikes" value={data.totals.dislikes.toLocaleString()} />
                  <StatCard label="Comments" value={data.totals.comments.toLocaleString()} now={data.totals.comments} before={data.previous.comments} note="From other people" />
                  <StatCard label="Likes per 100 views" value={data.totals.likesPer100Views === null ? "–" : String(data.totals.likesPer100Views)} />
                </dl>
              </section>

              <div className="grid gap-6 lg:grid-cols-2">
                <section aria-labelledby="top-heading" className="space-y-2">
                  <h2 id="top-heading" className="font-semibold">Top videos</h2>
                  {data.topVideos.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No views in this period.</p>
                  ) : (
                    <ol className="divide-y rounded-lg border">
                      {data.topVideos.map((video, i) => (
                        <li key={video._id} className="flex items-center gap-3 p-3 text-sm">
                          <span className="w-5 text-muted-foreground">{i + 1}</span>
                          <Link href={`/studio/${video._id}`} className="min-w-0 flex-1 truncate hover:underline">{videoTitle(video)}</Link>
                          <span className="shrink-0 text-right text-xs text-muted-foreground">
                            {video.periodViews.toLocaleString()} {video.periodViews === 1 ? "view" : "views"}
                            <br />
                            {formatWatchTime(video.periodWatchSeconds)}
                          </span>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>

                <section aria-labelledby="sources-heading" className="space-y-2">
                  <h2 id="sources-heading" className="font-semibold">Traffic sources</h2>
                  <Sources sources={data.sources} />
                </section>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function Sources({ sources }: { sources: Record<string, number> }) {
  const rows = Object.entries(sources).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((all, [, n]) => all + n, 0);
  if (!total) return <p className="text-sm text-muted-foreground">No views in this period.</p>;
  return (
    <ul className="space-y-2 rounded-lg border p-3">
      {rows.map(([name, n]) => (
        <li key={name} className="text-sm">
          <div className="flex justify-between">
            <span>{SOURCE_LABELS[name] ?? name}</span>
            <span className="text-muted-foreground">{n.toLocaleString()} ({Math.round((n / total) * 100)}%)</span>
          </div>
          <div className="mt-1 h-1.5 rounded bg-secondary" aria-hidden="true">
            <div className="h-full rounded bg-blue-500" style={{ width: `${(n / total) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
