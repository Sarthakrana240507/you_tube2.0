import Hls from "hls.js";
import { Maximize, Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX } from "lucide-react";
import { useRouter } from "next/router";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { toast } from "sonner";
import { useAuth } from "@/lib/AuthContext";
import { assetUrl } from "@/lib/config";
import { formatDuration, streamSrc, videoSrc, videoTitle } from "@/lib/video";
import type { Video } from "@/types";

// Watch-time limit per video for each plan, in minutes. Gold is unlimited.
const LIMITS: Record<string, number> = { Free: 5, Bronze: 7, Silver: 10 };

interface Props {
  video: Video;
  nextVideoId?: string;
  onShowComments?: () => void;
  onCloseSite?: () => void;
}

export default function Videopplayer({ video, nextVideoId, onShowComments, onCloseSite }: Props) {
  const router = useRouter();
  const { user } = useAuth();
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const taps = useRef({ count: 0, timer: 0 });
  const limitReached = useRef(false);

  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [controls, setControls] = useState(true);
  const [failed, setFailed] = useState(false);
  const [indicator, setIndicator] = useState<"forward" | "backward" | null>(null);
  const stream = streamSrc(video);
  const src = stream || videoSrc(video);

  // Streams switch quality with the connection. hls.js does this where the browser cannot.
  useEffect(() => {
    const player = videoRef.current;
    if (!player || !stream) return;
    if (!Hls.isSupported()) {
      player.src = stream;
      return;
    }
    const hls = new Hls();
    let recovered = false;
    hls.on(Hls.Events.ERROR, (_, data) => {
      if (!data.fatal) return;
      if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recovered) {
        recovered = true;
        hls.recoverMediaError();
      } else setFailed(true);
    });
    hls.loadSource(stream);
    hls.attachMedia(player);
    return () => hls.destroy();
  }, [stream]);

  useEffect(() => {
    if (!controls || !playing) return;
    const timer = window.setTimeout(() => setControls(false), 3000);
    return () => window.clearTimeout(timer);
  }, [controls, playing]);

  useEffect(() => {
    if (!videoRef.current) return;
    videoRef.current.volume = volume;
    videoRef.current.muted = muted;
  }, [volume, muted]);

  useEffect(() => {
    const pending = taps.current;
    return () => window.clearTimeout(pending.timer);
  }, []);

  if (!src || failed) {
    return (
      <div role="alert" className="flex aspect-video items-center justify-center rounded-xl bg-black p-4 text-center text-white">
        This video cannot be played.
      </div>
    );
  }

  const togglePlay = () => {
    const player = videoRef.current;
    if (!player) return;
    if (player.paused) player.play().catch(() => setPlaying(false));
    else player.pause();
  };

  const skip = (seconds: number) => {
    if (!videoRef.current) return;
    videoRef.current.currentTime += seconds;
    setIndicator(seconds > 0 ? "forward" : "backward");
    window.setTimeout(() => setIndicator(null), 800);
  };

  const onTimeUpdate = () => {
    const player = videoRef.current;
    if (!player) return;
    setTime(player.currentTime);

    const plan = user?.plan || "Free";
    const limit = LIMITS[plan];
    if (limit && player.currentTime >= limit * 60 && !limitReached.current) {
      limitReached.current = true;
      player.pause();
      toast.error("Limit reached!", {
        description: `The ${plan} plan allows only ${limit} minutes per video. Upgrade for unlimited access!`,
      });
      router.push("/premium");
    }
  };

  /* Gestures: 1 tap middle = play/pause, 2 taps sides = seek 10s,
     3 taps: middle = next video, right = leave, left = comments. */
  const gesture = (count: number, region: "left" | "middle" | "right") => {
    if (count === 1 && region === "middle") togglePlay();
    if (count === 2 && region !== "middle") skip(region === "right" ? 10 : -10);
    if (count >= 3) {
      if (region === "middle" && nextVideoId) router.push(`/watch/${nextVideoId}`);
      if (region === "right") onCloseSite?.();
      if (region === "left") onShowComments?.();
    }
  };

  const onTap = (e: MouseEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const position = (e.clientX - rect.left) / rect.width;
    const region = position < 0.33 ? "left" : position > 0.66 ? "right" : "middle";
    setControls(true);
    window.clearTimeout(taps.current.timer);
    taps.current.count += 1;
    taps.current.timer = window.setTimeout(() => {
      gesture(taps.current.count, region);
      taps.current.count = 0;
    }, 300);
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else containerRef.current?.requestFullscreen();
  };

  const silent = muted || volume === 0;

  return (
    <div
      ref={containerRef}
      className="relative aspect-video cursor-pointer select-none overflow-hidden rounded-xl bg-black"
      onClick={onTap}
      onMouseMove={() => setControls(true)}
    >
      <video
        ref={videoRef}
        src={stream ? undefined : src}
        poster={assetUrl(video.thumbnail)}
        aria-label={videoTitle(video)}
        autoPlay
        playsInline
        onTimeUpdate={onTimeUpdate}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onError={() => setFailed(true)}
        className="h-full w-full object-contain"
      />

      {indicator && (
        <div className={`pointer-events-none absolute inset-y-0 flex w-1/3 animate-pulse items-center justify-center bg-white/5 text-white ${indicator === "backward" ? "left-0" : "right-0"}`}>
          <div className="flex flex-col items-center">
            {indicator === "forward" ? <RotateCw size={40} /> : <RotateCcw size={40} />}
            <span className="text-xl font-bold">{indicator === "forward" ? "+10s" : "-10s"}</span>
          </div>
        </div>
      )}

      {/* Clicks on the control bar must not count as gestures. */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute inset-x-0 bottom-0 cursor-default space-y-2 bg-gradient-to-t from-black/80 to-transparent p-3 text-white transition-opacity focus-within:opacity-100 ${controls ? "opacity-100" : "opacity-0"}`}
      >
        <input
          type="range"
          aria-label="Seek"
          min={0}
          max={duration || 0}
          step={0.1}
          value={time}
          onChange={(e) => {
            if (videoRef.current) videoRef.current.currentTime = Number(e.target.value);
          }}
          className="block w-full accent-red-600"
        />
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button aria-label={playing ? "Pause" : "Play"} onClick={togglePlay}>
              {playing ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" />}
            </button>
            <button aria-label={silent ? "Unmute" : "Mute"} onClick={() => { setMuted(!silent); if (volume === 0) setVolume(1); }}>
              {silent ? <VolumeX size={20} /> : <Volume2 size={20} />}
            </button>
            <input
              type="range"
              aria-label="Volume"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => { setVolume(Number(e.target.value)); setMuted(false); }}
              className="hidden w-20 accent-white sm:block"
            />
            <span className="text-xs tabular-nums">
              {formatDuration(time)} / {formatDuration(duration)}
            </span>
          </div>
          <button aria-label="Fullscreen" onClick={toggleFullscreen}>
            <Maximize size={20} />
          </button>
        </div>
      </div>
    </div>
  );
}
