import { cn } from "@/lib/utils";

export const channelTabs = [
  { id: "videos", label: "Videos" },
  { id: "about", label: "About" },
] as const;

export type ChannelTab = (typeof channelTabs)[number]["id"];

export default function Channeltabs({ active, onChange }: { active: ChannelTab; onChange: (tab: ChannelTab) => void }) {
  return (
    <div role="tablist" className="flex gap-8 overflow-x-auto border-b px-4">
      {channelTabs.map((tab) => (
        <button
          key={tab.id}
          role="tab"
          aria-selected={active === tab.id}
          onClick={() => onChange(tab.id)}
          className={cn(
            "border-b-2 py-3 text-sm font-medium",
            active === tab.id ? "border-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
