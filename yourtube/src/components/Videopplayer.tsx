import Hls from "hls.js";
import { Captions, Maximize, Minimize, Pause, PictureInPicture2, Play, RectangleHorizontal, RotateCcw, RotateCw, Settings, Volume2, VolumeX } from "lucide-react";
import { useRouter } from "next/router";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { toast } from "sonner";
import api, { errorMessage } from "@/lib/axiosinstance";
import { useAuth } from "@/lib/AuthContext";
import { assetUrl } from "@/lib/config";
import { usePreference } from "@/lib/usePreference";
import { useWatchTracking } from "@/lib/useWatchTracking";
import { formatDuration, streamSrc, videoSrc, videoTitle } from "@/lib/video";
import type { Video } from "@/types";
import PlayerSettings, { type QualityOption } from "./PlayerSettings";

// Watch-time limit per video for each plan, in minutes. Gold is unlimited.
const LIMITS: Record<string, number> = { Free: 5, Bronze: 7, Silver: 10 };
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;
const UP_NEXT_SECONDS = 5;

interface Props {
  video: Video;
  nextVideoId?: string;
  theater?: boolean;
  onTheater?: () => void;
  onShowComments?: () => void;
  onCloseSite?: () => void;
  /** Seconds to start at, from a shared link. It wins over where this viewer stopped. */
  startAt?: number;
  /** Added to the address of the next video, to stay in a playlist. */
  nextQuery?: string;
}

interface Level {
  height: number;
  index: number;
}
interface Track {
  _id: string;
  language: string;
  label: string;
  url: string;
}

/** Height of the shorter side, which is how the qualities are named (a portrait 360x640 is 360p). */
const shortSide = (width?: number, height?: number) => Math.min(width || Infinity, height || Infinity);

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable) && !(target instanceof HTMLInputElement && target.type === "range");

export default function Videopplayer({ video, nextVideoId, theater, onTheater, onShowComments, onCloseSite, startAt, nextQuery = "" }: Props) {
  const router = useRouter();
  const { user } = useAuth();
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const taps = useRef({ count: 0, timer: 0 });
  const limitReached = useRef(false);
  const resumed = useRef(false);

  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(true);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(video.duration ?? 0);
  const [volume, setVolume] = usePreference("volume", 1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = usePreference("speed", 1);
  const [autoplay, setAutoplay] = usePreference("autoplay", true);
  const [captionChoice, setCaptionChoice] = usePreference("captions", "off");
  const [controls, setControls] = useState(true);
  const [menu, setMenu] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [indicator, setIndicator] = useState<"forward" | "backward" | null>(null);
  const [levels, setLevels] = useState<Level[]>([]);
  const [quality, setQuality] = useState(-1);
  const [activeHeight, setActiveHeight] = useState(0);
  const [nativeHeight, setNativeHeight] = useState(0);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [upNext, setUpNext] = useState<number | null>(null);

  // The player only renders in the browser, after the page has loaded.
  const pipSupported = typeof document !== "undefined" && Boolean(document.pictureInPictureEnabled);
  const stream = streamSrc(video);
  const src = stream || videoSrc(video);
  const resume = startAt ?? video.resume ?? 0;
  const ready = Boolean(src);

  useWatchTracking(video._id, videoRef, ready && !error);

  // Streams switch quality with the connection. hls.js does this where the browser cannot.
  useEffect(() => {
    const player = videoRef.current;
    if (!player || !stream) return;
    if (!Hls.isSupported()) {
      player.src = stream;
      return;
    }
    const hls = new Hls({ startPosition: resume > 0 ? resume : -1 });
    hlsRef.current = hls;
    let networkRetries = 0;
    let mediaRecoveries = 0;

    hls.on(Hls.Events.MANIFEST_PARSED, (_, data) => {
      // Only the qualities the stream really has, once each.
      const seen = new Map<number, number>();
      data.levels.forEach((level, index) => {
        const height = shortSide(level.width, level.height);
        if (Number.isFinite(height) && !seen.has(height)) seen.set(height, index);
      });
      setLevels([...seen].map(([height, index]) => ({ height, index })).sort((a, b) => b.height - a.height));
    });
    hls.on(Hls.Events.LEVEL_SWITCHED, (_, data) => {
      const level = hls.levels[data.level];
      if (level) setActiveHeight(shortSide(level.width, level.height));
    });
    hls.on(Hls.Events.ERROR, (_, data) => {
      if (!data.fatal) return;
      if (data.type === Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 3) {
        networkRetries += 1;
        // A playlist that failed to load has to be asked for again; a video piece resumes loading.
        const playlist = data.details === Hls.ErrorDetails.MANIFEST_LOAD_ERROR || data.details === Hls.ErrorDetails.MANIFEST_LOAD_TIMEOUT;
        window.setTimeout(() => (playlist ? hls.loadSource(stream) : hls.startLoad()), 1000 * networkRetries);
      } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR && mediaRecoveries < 2) {
        mediaRecoveries += 1;
        if (mediaRecoveries === 2) hls.swapAudioCodec();
        hls.recoverMediaError();
      } else {
        setError(data.type === Hls.ErrorTypes.NETWORK_ERROR ? "The connection was lost while loading this video." : "This video could not be played.");
      }
    });
    hls.loadSource(stream);
    hls.attachMedia(player);
    return () => {
      hls.destroy();
      hlsRef.current = null;
    };
    // `resume` is only the starting place, not a reason to reload the stream.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream, attempt]);

  // Subtitles are small text files, loaded with the sign-in details so private videos work too.
  useEffect(() => {
    const list = video.captions ?? [];
    if (!list.length) return;
    let active = true;
    const urls: string[] = [];
    Promise.all(
      list.map(async (caption) => {
        const { data } = await api.get<{ vtt: string }>(`/videos/${video._id}/captions/${caption._id}`);
        const url = URL.createObjectURL(new Blob([data.vtt], { type: "text/vtt" }));
        urls.push(url);
        return { ...caption, url };
      })
    )
      .then((loaded) => active && setTracks(loaded))
      .catch((err) => console.warn("Subtitles not loaded:", errorMessage(err)));
    return () => {
      active = false;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [video._id, video.captions]);

  const activeTrack = tracks.find((track) => track.language === captionChoice);
  useEffect(() => {
    const player = videoRef.current;
    if (!player) return;
    const apply = () => {
      for (const track of Array.from(player.textTracks)) {
        track.mode = captionChoice !== "off" && track.language === captionChoice ? "showing" : "disabled";
      }
    };
    apply();
    player.textTracks.addEventListener("addtrack", apply);
    return () => player.textTracks.removeEventListener("addtrack", apply);
  }, [captionChoice, tracks]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = speed;
  }, [speed, attempt]);

  useEffect(() => {
    if (!videoRef.current) return;
    videoRef.current.volume = volume;
    videoRef.current.muted = muted;
  }, [volume, muted]);

  useEffect(() => {
    if (!controls || !playing || menu) return;
    const timer = window.setTimeout(() => setControls(false), 3000);
    return () => window.clearTimeout(timer);
  }, [controls, playing, menu]);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === containerRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  // After a video ends, the next one starts unless the viewer stops it.
  useEffect(() => {
    if (upNext === null) return;
    if (upNext <= 0) {
      if (nextVideoId) router.push(`/watch/${nextVideoId}${nextQuery}`);
      return;
    }
    const timer = window.setTimeout(() => setUpNext(upNext - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [upNext, nextVideoId, nextQuery, router]);

  useEffect(() => {
    const pending = taps.current;
    return () => window.clearTimeout(pending.timer);
  }, []);

  const togglePlay = () => {
    const player = videoRef.current;
    if (!player) return;
    setUpNext(null);
    if (player.paused) player.play().catch((err: Error) => err.name !== "AbortError" && setPlaying(false));
    else player.pause();
  };

  const skip = (seconds: number, show = true) => {
    const player = videoRef.current;
    if (!player) return;
    player.currentTime = Math.max(0, Math.min(player.duration || Infinity, player.currentTime + seconds));
    if (show) {
      setIndicator(seconds > 0 ? "forward" : "backward");
      window.setTimeout(() => setIndicator(null), 800);
    }
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else containerRef.current?.requestFullscreen().catch((err) => toast.error(errorMessage(err)));
  };

  const togglePip = async () => {
    const player = videoRef.current;
    if (!player || !document.pictureInPictureEnabled) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await player.requestPictureInPicture();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const toggleCaptions = () => {
    if (!tracks.length) return toast.info("This video has no subtitles");
    setCaptionChoice(activeTrack ? "off" : tracks[0].language);
  };

  const changeSpeed = (direction: 1 | -1) => {
    const at = SPEEDS.indexOf(speed as (typeof SPEEDS)[number]);
    const next = SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, (at < 0 ? SPEEDS.indexOf(1) : at) + direction))];
    setSpeed(next);
    toast(`Speed ${next}x`, { duration: 800 });
  };

  const selectQuality = (id: number) => {
    setQuality(id);
    const hls = hlsRef.current;
    if (!hls) return;
    hls.currentLevel = id === -1 ? -1 : (levels.find((level) => level.height === id)?.index ?? -1);
  };

  // Keyboard shortcuts work wherever the page is focused, except while typing or in a dialog.
  const actions = useRef<(event: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    actions.current = (event) => {
      const player = videoRef.current;
      if (!player || isTyping(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      const key = event.key;
      // Space and Enter belong to a focused button or link.
      if ((key === " " || key === "Enter") && target?.closest("button, a, [role^='menuitem']")) return;

      const run = (action: () => void) => {
        event.preventDefault();
        setControls(true);
        action();
      };
      const jumpTo = (seconds: number) => {
        player.currentTime = seconds;
      };

      switch (key) {
        case " ":
        case "k":
        case "K":
          return run(togglePlay);
        case "j":
        case "J":
          return run(() => skip(-10));
        case "l":
        case "L":
          return run(() => skip(10));
        case "ArrowLeft":
          return run(() => skip(-5));
        case "ArrowRight":
          return run(() => skip(5));
        case "ArrowUp":
          return run(() => {
            setMuted(false);
            setVolume(Math.min(1, Math.round((volume + 0.1) * 10) / 10));
          });
        case "ArrowDown":
          return run(() => setVolume(Math.max(0, Math.round((volume - 0.1) * 10) / 10)));
        case "m":
        case "M":
          return run(() => setMuted(!muted));
        case "f":
        case "F":
          return run(toggleFullscreen);
        case "t":
        case "T":
          return run(() => onTheater?.());
        case "p":
        case "P":
          return run(togglePip);
        case "c":
        case "C":
          return run(toggleCaptions);
        case "<":
          return run(() => changeSpeed(-1));
        case ">":
          return run(() => changeSpeed(1));
        case "Home":
          return run(() => jumpTo(0));
        case "End":
          return run(() => jumpTo(player.duration || 0));
        case "Escape":
          return setMenu(false);
        default:
          if (/^[0-9]$/.test(key) && player.duration) run(() => jumpTo((player.duration * Number(key)) / 10));
      }
    };
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => actions.current(event);
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, []);

  if (!ready || error) {
    return (
      <div role="alert" className="flex aspect-video flex-col items-center justify-center gap-3 rounded-xl bg-black p-4 text-center text-white">
        <p>{error ?? "This video cannot be played."}</p>
        {error && (
          <button
            onClick={() => {
              setError(null);
              setWaiting(true);
              setAttempt((n) => n + 1);
            }}
            className="rounded-full bg-white px-4 py-1.5 text-sm font-medium text-black"
          >
            Try again
          </button>
        )}
      </div>
    );
  }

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

  const onLoadedMetadata = () => {
    const player = videoRef.current;
    if (!player) return;
    setDuration(player.duration);
    setNativeHeight(shortSide(player.videoWidth, player.videoHeight));
    player.playbackRate = speed;
    if (!resumed.current) {
      resumed.current = true;
      // hls.js starts at the right place by itself; a plain file needs to be moved.
      if (resume > 0 && !hlsRef.current) player.currentTime = resume;
      if (resume > 0 && startAt === undefined) toast(`Continuing from ${formatDuration(resume)}`, { duration: 2500 });
    }
  };

  const onVideoError = () => {
    // With a stream, hls.js reports the problem itself, with a chance to recover first.
    if (hlsRef.current) return;
    const code = videoRef.current?.error?.code;
    setError(
      code === MediaError.MEDIA_ERR_NETWORK
        ? "The connection was lost while loading this video."
        : code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED
          ? "This video's format cannot be played in your browser."
          : "This video could not be played."
    );
  };

  /* Gestures: 1 tap middle = play/pause, 2 taps sides = seek 10s,
     3 taps: middle = next video, right = leave, left = comments. */
  const gesture = (count: number, region: "left" | "middle" | "right") => {
    if (count === 1 && region === "middle") togglePlay();
    if (count === 2 && region !== "middle") skip(region === "right" ? 10 : -10);
    if (count >= 3) {
      if (region === "middle" && nextVideoId) router.push(`/watch/${nextVideoId}${nextQuery}`);
      if (region === "right") onCloseSite?.();
      if (region === "left") onShowComments?.();
    }
  };

  const onTap = (e: MouseEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const position = (e.clientX - rect.left) / rect.width;
    const region = position < 0.33 ? "left" : position > 0.66 ? "right" : "middle";
    setControls(true);
    setMenu(false);
    window.clearTimeout(taps.current.timer);
    taps.current.count += 1;
    taps.current.timer = window.setTimeout(() => {
      gesture(taps.current.count, region);
      taps.current.count = 0;
    }, 300);
  };

  const silent = muted || volume === 0;
  const qualities: QualityOption[] = stream
    ? [...(levels.length > 1 ? [{ id: -1, label: "Auto" }] : []), ...levels.map((level) => ({ id: level.height, label: `${level.height}p` }))]
    : [{ id: -1, label: nativeHeight ? `${nativeHeight}p (original)` : "Original" }];
  const qualityNow =
    !stream ? (nativeHeight ? `${nativeHeight}p` : "Original") : levels.length === 1 ? `${levels[0].height}p` : quality === -1 ? `Auto${activeHeight ? ` (${activeHeight}p)` : ""}` : `${quality}p`;
  const qualityChoice = !stream || levels.length === 1 ? (stream ? levels[0].height : -1) : quality;

  return (
    <div
      ref={containerRef}
      className={`relative cursor-pointer select-none overflow-hidden bg-black ${fullscreen ? "h-full w-full" : theater ? "mx-auto max-h-[80vh] w-full" : "rounded-xl"} ${fullscreen ? "" : "aspect-video"}`}
      onClick={onTap}
      onMouseMove={() => setControls(true)}
    >
      <video
        key={attempt}
        ref={videoRef}
        src={stream ? undefined : src}
        poster={assetUrl(video.thumbnail)}
        aria-label={videoTitle(video)}
        autoPlay
        playsInline
        onTimeUpdate={onTimeUpdate}
        onLoadedMetadata={onLoadedMetadata}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onPlaying={() => setWaiting(false)}
        onCanPlay={() => setWaiting(false)}
        onWaiting={() => setWaiting(true)}
        onEnded={() => autoplay && nextVideoId && setUpNext(UP_NEXT_SECONDS)}
        onError={onVideoError}
        className="h-full w-full object-contain"
      >
        {tracks.map((track) => (
          <track key={track._id} kind="subtitles" src={track.url} srcLang={track.language} label={track.label} />
        ))}
      </video>

      {waiting && !error && (
        <div role="status" aria-label="Loading video" className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-white/30 border-t-white" />
        </div>
      )}

      {indicator && (
        <div className={`pointer-events-none absolute inset-y-0 flex w-1/3 animate-pulse items-center justify-center bg-white/5 text-white ${indicator === "backward" ? "left-0" : "right-0"}`}>
          <div className="flex flex-col items-center">
            {indicator === "forward" ? <RotateCw size={40} /> : <RotateCcw size={40} />}
            <span className="text-xl font-bold">{indicator === "forward" ? "+10s" : "-10s"}</span>
          </div>
        </div>
      )}

      {upNext !== null && (
        <div onClick={(e) => e.stopPropagation()} className="absolute inset-0 flex cursor-default flex-col items-center justify-center gap-3 bg-black/70 text-white">
          <p>Up next in {upNext}</p>
          <div className="flex gap-2">
            <button onClick={() => nextVideoId && router.push(`/watch/${nextVideoId}${nextQuery}`)} className="rounded-full bg-white px-4 py-1.5 text-sm font-medium text-black">Play now</button>
            <button onClick={() => setUpNext(null)} className="rounded-full border border-white px-4 py-1.5 text-sm">Cancel</button>
          </div>
        </div>
      )}

      {menu && (
        <div onClick={(e) => e.stopPropagation()}>
          <PlayerSettings
            speeds={SPEEDS}
            speed={speed}
            onSpeed={setSpeed}
            qualities={qualities}
            quality={qualityChoice}
            qualityNow={qualityNow}
            onQuality={selectQuality}
            captions={tracks}
            caption={captionChoice}
            onCaption={setCaptionChoice}
            onClose={() => setMenu(false)}
          />
        </div>
      )}

      {/* Clicks on the control bar must not count as gestures. */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute inset-x-0 bottom-0 cursor-default space-y-1 bg-gradient-to-t from-black/80 to-transparent p-3 text-white transition-opacity focus-within:opacity-100 ${controls || !playing ? "opacity-100" : "opacity-0"}`}
      >
        <input
          type="range"
          aria-label="Seek"
          aria-valuetext={`${formatDuration(time)} of ${formatDuration(duration)}`}
          min={0}
          max={duration || 0}
          step={0.1}
          value={Math.min(time, duration || 0)}
          onChange={(e) => {
            if (videoRef.current) videoRef.current.currentTime = Number(e.target.value);
          }}
          className="block w-full accent-red-600"
        />
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 sm:gap-4">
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
          <div className="flex items-center gap-3 sm:gap-4">
            {nextVideoId && (
              <label className="hidden items-center gap-1 text-xs sm:flex" title="Play the next video when this one ends">
                <input type="checkbox" role="switch" checked={autoplay} onChange={(e) => setAutoplay(e.target.checked)} aria-label="Autoplay next video" className="accent-red-600" />
                Autoplay
              </label>
            )}
            {tracks.length > 0 && (
              <button aria-label="Subtitles" aria-pressed={Boolean(activeTrack)} onClick={toggleCaptions} className={activeTrack ? "" : "opacity-70"}>
                <Captions size={22} />
              </button>
            )}
            <button aria-label="Settings" aria-expanded={menu} aria-haspopup="menu" onClick={() => setMenu(!menu)}>
              <Settings size={20} />
            </button>
            {pipSupported && (
              <button aria-label="Picture in picture" onClick={togglePip}>
                <PictureInPicture2 size={20} />
              </button>
            )}
            {onTheater && (
              <button aria-label="Theater mode" aria-pressed={Boolean(theater)} onClick={onTheater} className="hidden xl:block">
                <RectangleHorizontal size={22} />
              </button>
            )}
            <button aria-label={fullscreen ? "Exit full screen" : "Fullscreen"} onClick={toggleFullscreen}>
              {fullscreen ? <Minimize size={20} /> : <Maximize size={20} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
