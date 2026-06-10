import {
  YT_STATE_BUFFERING,
  YT_STATE_ENDED,
  YT_STATE_PAUSED,
  YT_STATE_PLAYING,
  type YtPlayerApi,
} from "@/lib/youtube-watch";

type Hold = {
  id: number;
  t: number;
  wasMuted: boolean;
};

const holds = new WeakMap<YtPlayerApi, Hold>();

/** Freeze frame without YT PAUSED state — avoids the center play icon overlay. */
export function softPauseYoutube(p: YtPlayerApi): void {
  releaseSoftPause(p);

  let t = 0;
  try {
    t = p.getCurrentTime();
  } catch {
    return;
  }

  let wasMuted = false;
  try {
    wasMuted = p.isMuted();
    p.mute();
    p.seekTo(t, true);
    const st = p.getPlayerState();
    if (st !== YT_STATE_PLAYING && st !== YT_STATE_BUFFERING) {
      p.playVideo();
    }
  } catch {
    return;
  }

  const id = window.setInterval(() => {
    try {
      const st = p.getPlayerState();
      if (st === YT_STATE_PAUSED || st === YT_STATE_ENDED) {
        p.playVideo();
      }
      const now = p.getCurrentTime();
      if (Math.abs(now - t) > 0.2) {
        p.seekTo(t, true);
      }
    } catch {
      /* ignore */
    }
  }, 120);

  holds.set(p, { id, t, wasMuted });
}

export function isSoftPaused(p: YtPlayerApi): boolean {
  return holds.has(p);
}

export function releaseSoftPause(p: YtPlayerApi): void {
  const hold = holds.get(p);
  if (!hold) return;
  clearInterval(hold.id);
  holds.delete(p);
  try {
    if (!hold.wasMuted) p.unMute();
  } catch {
    /* ignore */
  }
}

/** End soft pause and resume normal playback. */
export function resumeYoutube(p: YtPlayerApi): void {
  releaseSoftPause(p);
  try {
    p.playVideo();
  } catch {
    /* ignore */
  }
}

/** True when player is playing or frozen via soft pause (not hard-paused). */
export function isYoutubeActiveOrFrozen(p: YtPlayerApi): boolean {
  if (isSoftPaused(p)) return true;
  try {
    const st = p.getPlayerState();
    return st === YT_STATE_PLAYING || st === YT_STATE_BUFFERING;
  } catch {
    return false;
  }
}
