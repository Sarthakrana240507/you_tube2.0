import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export interface Chip {
  id: string;
  label: string;
}

/** Scrollable row of feed choices. */
export default function CategoryBar({ chips, active, onSelect }: { chips: Chip[]; active: string; onSelect: (id: string) => void }) {
  const row = useRef<HTMLDivElement>(null);

  // A choice taken from the address bar or Explore may be further along the row.
  useEffect(() => {
    row.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [active]);

  return (
    <div ref={row} role="group" aria-label="Choose what to watch" className="flex gap-2 overflow-x-auto px-4 py-3 md:px-6 [scrollbar-width:none]">
      {chips.map((chip) => (
        <button
          key={chip.id}
          type="button"
          aria-pressed={active === chip.id}
          onClick={() => onSelect(chip.id)}
          className={cn(
            "shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
            active === chip.id ? "bg-foreground text-background" : "bg-secondary hover:bg-secondary/70"
          )}
        >
          {chip.label}
        </button>
      ))}
    </div>
  );
}
