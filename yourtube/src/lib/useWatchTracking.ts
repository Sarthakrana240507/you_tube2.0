import { useEffect, type RefObject } from "react";
import api, { errorMessage } from "./axiosinstance";
import { watchSource } from "./navigation";

const REPORT_EVERY = 10_000;

/**
 * Tells the server what the player has really played, every ten seconds and when playback stops.
 * Time is counted only while the video moves forward by itself: seeking, pausing and a hidden
 * tab add nothing. The server makes the final decision on views (see services/watch.js).
 */
export function useWatchTracking(videoId: string, player: RefObject<HTMLVideoElement | null>, enabled = true) {
  useEffect(() => {
    const element = player.current;
    if (!element || !enabled) return;

    let pending = 0; // seconds of real time watched since the last report
    let last = element.currentTime;
    let started = false;
    // Where this viewer came from, asked once: it is the page that led here, not the one they move to next.
    const source = watchSource();

    const send = () => {
      if (!started) return;
      const watched = Math.min(pending, 120);
      pending = 0;
      const position = element.ended ? 0 : element.currentTime;
      api.post(`/videos/${videoId}/watch`, { position, watched, source }).catch((error) => console.warn("Watch time not saved:", errorMessage(error)));
    };

    const onPlay = () => {
      last = element.currentTime;
      if (!started) {
        started = true;
        send(); // starts the clock on the server
      }
    };
    const onTime = () => {
      const moved = element.currentTime - last;
      last = element.currentTime;
      const rate = element.playbackRate || 1;
      // A jump (seeking) is not watching; a normal step is at most a fraction of a second.
      if (!element.paused && !element.seeking && moved > 0 && moved < 1.5 * rate + 0.5) pending += moved / rate;
    };
    const resync = () => {
      last = element.currentTime;
    };
    const onHidden = () => {
      if (document.visibilityState === "hidden") send();
    };

    element.addEventListener("play", onPlay);
    element.addEventListener("timeupdate", onTime);
    element.addEventListener("seeking", resync);
    element.addEventListener("seeked", resync);
    element.addEventListener("pause", send);
    element.addEventListener("ended", send);
    document.addEventListener("visibilitychange", onHidden);
    const timer = window.setInterval(() => {
      if (!element.paused) send();
    }, REPORT_EVERY);

    return () => {
      window.clearInterval(timer);
      element.removeEventListener("play", onPlay);
      element.removeEventListener("timeupdate", onTime);
      element.removeEventListener("seeking", resync);
      element.removeEventListener("seeked", resync);
      element.removeEventListener("pause", send);
      element.removeEventListener("ended", send);
      document.removeEventListener("visibilitychange", onHidden);
      send();
    };
  }, [videoId, player, enabled]);
}
