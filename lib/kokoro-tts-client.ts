/**
 * Kokoro TTS (open model, 82M params) served by a small program running natively
 * on the user's Mac (~/kokoro-local/server.mjs, started at login by launchd):
 * http://127.0.0.1:8880. Chrome no longer loads the 325 MB model itself — on an
 * 8 GB M1 that froze the browser.
 *
 * When the Mac server is not reachable (phones, another computer, server off)
 * every Kokoro call rejects and callers use their fallback voice.
 */

const LOCAL_KOKORO_URL = "http://127.0.0.1:8880";
/**
 * Chrome's Local Network Access: an https page calling this Mac needs the
 * user's permission, and says which address space it targets so Chrome asks
 * instead of blocking. Other browsers ignore the field.
 */
const LOCAL_FETCH_INIT = { targetAddressSpace: "loopback" } as RequestInit;
/** Re-check an unreachable server at most this often. */
const RETRY_AFTER_MS = 30_000;

/** text+voice → object URL (finished) */
const urlCache = new Map<string, string>();
/** text+voice → in-flight promise, so a prefetch and a play share one job */
const inFlight = new Map<string, Promise<string>>();
/** Requests to the Mac server that can still be cancelled. */
const controllers = new Set<AbortController>();

/**
 * Cancel every sentence still waiting on the Mac server (stop, skip, seek), so
 * the next sentence asked for does not queue behind them.
 */
export function cancelKokoroRequests(): void {
  for (const c of controllers) c.abort();
  controllers.clear();
  inFlight.clear();
}

let serverOk: boolean | null = null;
let lastProbe = 0;
let probing: Promise<boolean> | null = null;
const listeners = new Set<() => void>();

function setServerOk(ok: boolean): void {
  if (serverOk === ok) return;
  serverOk = ok;
  for (const fn of listeners) fn();
}

/** Ask the Mac server whether it is up (cached; re-checked after failures). */
export function probeLocalKokoro(): Promise<boolean> {
  if (typeof window === "undefined" || kokoroTtsDeviceTooSmall()) return Promise.resolve(false);
  if (serverOk) return Promise.resolve(true);
  if (probing) return probing;
  if (serverOk === false && Date.now() - lastProbe < RETRY_AFTER_MS) return Promise.resolve(false);
  lastProbe = Date.now();
  // Long timeout: the first call may wait on Chrome's permission prompt.
  probing = fetch(`${LOCAL_KOKORO_URL}/health`, { ...LOCAL_FETCH_INIT, signal: AbortSignal.timeout(20_000) })
    .then((r) => r.ok)
    .catch(() => false)
    .then((ok) => {
      probing = null;
      setServerOk(ok);
      return ok;
    });
  return probing;
}

/** Re-render hook: called whenever the server goes up or down. */
export function onLocalKokoroChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** WAV object URL for one sentence, from the Mac server. `speed` < 1 is read
 *  slower by the model itself (no warped, slowed-down playback). */
export function fetchKokoroTtsUrl(text: string, voice: string, speed = 1): Promise<string> {
  const key = speed === 1 ? `${voice}:${text}` : `${voice}@${speed}:${text}`;
  const hit = urlCache.get(key);
  if (hit) return Promise.resolve(hit);
  const running = inFlight.get(key);
  if (running) return running;
  const p = (async () => {
    if (!(await probeLocalKokoro())) throw new Error("kokoro_local_unavailable");
    const ctrl = new AbortController();
    controllers.add(ctrl);
    try {
      let res: Response;
      try {
        res = await fetch(`${LOCAL_KOKORO_URL}/tts`, {
          ...LOCAL_FETCH_INIT,
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(speed === 1 ? { text, voice } : { text, voice, speed }),
          signal: ctrl.signal,
        });
      } catch (e) {
        if (!ctrl.signal.aborted) {
          setServerOk(false);
          lastProbe = Date.now();
        }
        throw e;
      }
      if (!res.ok) throw new Error(`kokoro_local_${res.status}`);
      const url = URL.createObjectURL(await res.blob());
      urlCache.set(key, url);
      return url;
    } finally {
      controllers.delete(ctrl);
    }
  })().finally(() => {
    if (inFlight.get(key) === p) inFlight.delete(key);
  });
  inFlight.set(key, p);
  return p;
}

/** True when the Mac server answered (sentences then take about 1–4 s each). */
export function kokoroTtsReady(): boolean {
  return serverOk === true;
}

/** Check the Mac server early (e.g. when Kokoro is the chosen voice). */
export function warmKokoroTts(): void {
  void probeLocalKokoro();
}

export function kokoroTtsCached(text: string, voice: string): boolean {
  return urlCache.has(`${voice}:${text}`);
}

/** Phones and tablets never reach the Mac server. */
export function kokoroTtsDeviceTooSmall(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (/iPhone|iPad|iPod|Android|Mobile/i.test(ua)) return true;
  // iPadOS reports itself as a Mac; touch points give it away.
  return /Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1;
}

/** Kokoro can be tried here (a computer); whether the server is up is kokoroTtsReady(). */
export function kokoroTtsSupported(): boolean {
  return typeof window !== "undefined" && typeof Audio !== "undefined" && !kokoroTtsDeviceTooSmall();
}
