import { cn } from "@/lib/utils";

export type ChannelTab = "home" | "videos" | "shorts" | "live" | "playlists" | "community" | "about";

const LABELS: Record<ChannelTab, string> = {
  home: "Home",
  videos: "Videos",
  shorts: "Shorts",
  live: "Live",
  playlists: "Playlists",
  community: "Community",
  about: "About",
};

/** The tabs that have something to show: Home and About always, the others when the channel has that content. */
export const availableTabs = (has?: Partial<Record<ChannelTab, boolean>>): ChannelTab[] =>
  (["home", "videos", "shorts", "live", "playlists", "community", "about"] as const).filter((tab) => tab === "home" || tab === "about" || has?.[tab]);

export default function Channeltabs({ tabs, active, onChange }: { tabs: ChannelTab[]; active: ChannelTab; onChange: (tab: ChannelTab) => void }) {
  return (
    <div role="tablist" aria-label="Channel" className="flex gap-8 overflow-x-auto border-b px-4">
      {tabs.map((tab) => (
        <button
          key={tab}
          role="tab"
          aria-selected={active === tab}
          onClick={() => onChange(tab)}
          className={cn("border-b-2 py-3 text-sm font-medium", active === tab ? "border-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
        >
          {LABELS[tab]}
        </button>
      ))}
    </div>
  );
}
