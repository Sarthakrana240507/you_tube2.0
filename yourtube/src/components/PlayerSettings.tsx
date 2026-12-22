import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";

export interface QualityOption {
  /** -1 is "Auto"; otherwise the video's height in pixels. */
  id: number;
  label: string;
}

interface Props {
  speeds: readonly number[];
  speed: number;
  onSpeed: (speed: number) => void;
  qualities: QualityOption[];
  quality: number;
  qualityNow: string;
  onQuality: (id: number) => void;
  captions: { language: string; label: string }[];
  caption: string;
  onCaption: (language: string) => void;
  onClose: () => void;
}

export const SHORTCUTS = [
  ["Space or K", "Play or pause"],
  ["J / L", "Back or forward 10 seconds"],
  ["← / →", "Back or forward 5 seconds"],
  ["↑ / ↓", "Volume up or down"],
  ["0–9", "Jump to 0%–90% of the video"],
  ["Home / End", "Start or end"],
  ["M", "Mute"],
  ["F", "Full screen"],
  ["T", "Theater mode"],
  ["P", "Picture in picture"],
  ["C", "Subtitles on or off"],
  ["Shift + , / .", "Slower or faster"],
] as const;

type View = "main" | "speed" | "quality" | "captions" | "keys";

const speedLabel = (speed: number) => (speed === 1 ? "Normal" : `${speed}x`);

/** The gear menu. It is part of the player (not a pop-up), so that it also shows in full screen. */
export default function PlayerSettings(props: Props) {
  const [view, setView] = useState<View>("main");
  const activeCaption = props.captions.find((c) => c.language === props.caption);

  const row = (label: string, value: string | undefined, next: View) => (
    <button role="menuitem" onClick={() => setView(next)} className="flex w-full items-center justify-between gap-6 px-3 py-2 text-left hover:bg-white/10">
      <span>{label}</span>
      <span className="flex items-center gap-1 text-white/70">
        {value} <ChevronRight size={14} />
      </span>
    </button>
  );

  const choice = (label: string, selected: boolean, onPick: () => void) => (
    <button key={label} role="menuitemradio" aria-checked={selected} onClick={() => { onPick(); setView("main"); }} className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-white/10">
      <span className="w-4">{selected && <Check size={14} />}</span>
      {label}
    </button>
  );

  const back = (title: string) => (
    <button onClick={() => setView("main")} className="flex w-full items-center gap-1 border-b border-white/20 px-3 py-2 text-left font-medium hover:bg-white/10">
      <ChevronLeft size={16} /> {title}
    </button>
  );

  return (
    <div role="menu" aria-label="Player settings" onKeyDown={(e) => e.key === "Escape" && props.onClose()} className="absolute bottom-16 right-3 z-10 max-h-[70%] w-60 overflow-y-auto rounded-lg bg-black/90 py-1 text-sm text-white shadow-lg">
      {view === "main" && (
        <>
          {row("Playback speed", speedLabel(props.speed), "speed")}
          {row("Quality", props.qualityNow, "quality")}
          {row("Subtitles", activeCaption?.label ?? (props.captions.length ? "Off" : "None"), "captions")}
          {row("Keyboard shortcuts", undefined, "keys")}
        </>
      )}
      {view === "speed" && (
        <>
          {back("Playback speed")}
          {props.speeds.map((speed) => choice(speedLabel(speed), speed === props.speed, () => props.onSpeed(speed)))}
        </>
      )}
      {view === "quality" && (
        <>
          {back("Quality")}
          {props.qualities.map((q) => choice(q.label, q.id === props.quality, () => props.onQuality(q.id)))}
        </>
      )}
      {view === "captions" && (
        <>
          {back("Subtitles")}
          {props.captions.length === 0 && <p className="px-3 py-2 text-white/70">This video has no subtitles.</p>}
          {props.captions.length > 0 && choice("Off", !activeCaption, () => props.onCaption("off"))}
          {props.captions.map((c) => choice(c.label, c.language === props.caption, () => props.onCaption(c.language)))}
        </>
      )}
      {view === "keys" && (
        <>
          {back("Keyboard shortcuts")}
          <dl className="space-y-1 px-3 py-2">
            {SHORTCUTS.map(([keys, what]) => (
              <div key={keys} className="flex justify-between gap-3">
                <dt className="font-mono text-xs text-white/80">{keys}</dt>
                <dd className="text-right text-xs">{what}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </div>
  );
}
