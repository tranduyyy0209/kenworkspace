"use client";

import { loadYoutubeIframeApi, type YtPlayerApi } from "@/lib/youtube-watch";

type MusicPlayerOptions = {
  videoId: string;
  autoplay: boolean;
  onReady: (p: YtPlayerApi) => void;
  onStateChange: (state: number) => void;
  onError: (code: number) => void;
};

type EmbedMessage = {
  musicEmbed?: boolean;
  type?: "ready" | "tick" | "state" | "error";
  t?: number;
  d?: number;
  s?: number;
  code?: number;
};

/** Build the music icon's player inside `host`. `isCancelled` is checked once the API is loaded. */
export async function createMusicPlayer(
  host: HTMLElement,
  opts: MusicPlayerOptions,
  isCancelled: () => boolean,
): Promise<YtPlayerApi | null> {
  // Labels block playback on a page opened by IP: see app/api/music-embed.
  if (window.location.hostname === "127.0.0.1") return createLocalhostPlayer(host, opts);

  await loadYoutubeIframeApi();
  if (isCancelled() || !window.YT?.Player) return null;
  host.innerHTML = "";
  const target = document.createElement("div");
  host.appendChild(target);
  return new window.YT.Player(target, {
    videoId: opts.videoId,
    width: "100%",
    height: "100%",
    playerVars: {
      autoplay: opts.autoplay ? 1 : 0,
      controls: 0,
      modestbranding: 1,
      rel: 0,
      iv_load_policy: 3,
      disablekb: 1,
      fs: 0,
      playsinline: 1,
      origin: window.location.origin,
    },
    events: {
      onReady: (e) => opts.onReady(e.target),
      onStateChange: (e) => opts.onStateChange(e.data),
      onError: (e) => opts.onError(e.data),
    },
  });
}

/** The same player, run by a page on http://localhost and driven by messages. */
function createLocalhostPlayer(host: HTMLElement, opts: MusicPlayerOptions): YtPlayerApi {
  const origin = `http://localhost:${window.location.port}`;
  const frame = document.createElement("iframe");
  frame.allow = "autoplay; encrypted-media";
  frame.style.cssText = "width:100%;height:100%;border:0";
  frame.src = `${origin}/api/music-embed?v=${encodeURIComponent(opts.videoId)}&autoplay=${opts.autoplay ? 1 : 0}`;
  host.innerHTML = "";
  host.appendChild(frame);

  let time = 0;
  let duration = 0;
  let state = -1;
  const send = (cmd: string, sec?: number) => frame.contentWindow?.postMessage({ cmd, sec }, origin);
  const onMessage = (e: MessageEvent<EmbedMessage>) => {
    if (e.origin !== origin || e.source !== frame.contentWindow || !e.data?.musicEmbed) return;
    const m = e.data;
    if (m.type === "error") {
      opts.onError(m.code ?? 0);
      return;
    }
    time = m.t ?? time;
    duration = m.d ?? duration;
    state = m.s ?? state;
    if (m.type === "ready") opts.onReady(player);
    else if (m.type === "state") opts.onStateChange(state);
  };
  window.addEventListener("message", onMessage);

  // Only what the music icon uses.
  const api: Pick<
    YtPlayerApi,
    "getCurrentTime" | "getDuration" | "getPlayerState" | "seekTo" | "playVideo" | "pauseVideo" | "destroy"
  > = {
    getCurrentTime: () => time,
    getDuration: () => duration,
    getPlayerState: () => state,
    seekTo: (sec) => {
      time = sec;
      send("seek", sec);
    },
    playVideo: () => send("play"),
    pauseVideo: () => send("pause"),
    destroy: () => {
      window.removeEventListener("message", onMessage);
      frame.remove();
    },
  };
  const player = api as YtPlayerApi;
  return player;
}
