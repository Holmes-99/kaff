import { useEffect, useRef } from "react";

/* The few parts of YouTube's IFrame Player API that Kaff uses. */
interface YTPlayer {
  getCurrentTime(): number;
  getPlayerState(): number;
  getPlaybackRate(): number;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  playVideo(): void;
  destroy(): void;
}
declare global {
  interface Window {
    YT?: { Player: new (el: HTMLElement, options: object) => YTPlayer };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let api: Promise<void> | null = null;
function loadApi() {
  if (window.YT?.Player) return Promise.resolve();
  api ??= new Promise<void>((resolve, reject) => {
    const before = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { before?.(); resolve(); };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => { api = null; reject(new Error("YouTube couldn't load")); };
    document.head.append(script);
  });
  return api;
}

const PLAYING = 1;

/** A song clock that the signer can read every frame. */
export interface SongClock {
  /** Where the song is now, in seconds. */
  time(): number;
  /** Move the song (and so the signer) to this moment and keep playing. */
  seek(seconds: number): void;
}

/**
 * The song's official YouTube video, which Kaff never copies. Kaff only reads
 * where it is up to, so the signer can follow it. YouTube reports its time a few
 * times a second, so between reports the clock runs on by itself, and small
 * differences are eased out instead of jumping.
 */
export function YouTube({ videoId, title, part, onClock, onError }: {
  videoId: string;
  title: string;
  /** Only this stretch of the video plays, in seconds, when the signing covers part of the song. */
  part?: [number, number];
  onClock: (clock: SongClock | null) => void;
  onError: () => void;
}) {
  const holder = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let player: YTPlayer | null = null;
    let gone = false;
    let anchor = 0;
    let anchorWall = performance.now();
    let lastReported = -1;
    let shown = 0;

    const time = () => {
      if (!player) return 0;
      const now = performance.now();
      const reported = player.getCurrentTime();
      const playing = player.getPlayerState() === PLAYING;
      if (reported !== lastReported) {
        lastReported = reported;
        anchor = reported;
        anchorWall = now;
      }
      const target = playing ? anchor + ((now - anchorWall) / 1000) * player.getPlaybackRate() : reported;
      // Ease small differences away; follow big ones (a seek) at once.
      shown = Math.abs(target - shown) > 0.4 ? target : shown + (target - shown) * 0.25;
      return shown;
    };
    const seek = (seconds: number) => {
      if (!player) return;
      const to = Math.min(Math.max(part?.[0] ?? 0, seconds), (part?.[1] ?? Infinity) - 1);
      player.seekTo(to, true);
      player.playVideo();
      anchor = lastReported = shown = to;
      anchorWall = performance.now();
    };

    loadApi().then(() => {
      if (gone || !holder.current || !window.YT) return;
      const el = document.createElement("div");
      holder.current.append(el);
      player = new window.YT.Player(el, {
        host: "https://www.youtube-nocookie.com",
        videoId,
        width: "100%",
        height: "100%",
        // Kaff shows the lyrics itself, so YouTube's captions stay off.
        playerVars: {
          autoplay: 1, playsinline: 1, rel: 0,
          ...(part && { start: Math.floor(part[0]), end: Math.ceil(part[1]) }),
        },
        events: {
          onReady: () => { if (!gone) onClock({ time, seek }); },
          onError: () => { if (!gone) onError(); },
        },
      });
    }).catch(() => { if (!gone) onError(); });

    return () => {
      gone = true;
      onClock(null);
      player?.destroy();
      holder.current?.replaceChildren();
    };
  }, [videoId, part?.[0], part?.[1]]);

  return <div className="youtube" ref={holder} title={title} />;
}
