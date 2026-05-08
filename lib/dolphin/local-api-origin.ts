/**
 * Dolphin Anty **Local API** (default `http://127.0.0.1:3001/v1.0`) is served by the
 * Dolphin Anty **desktop app**, not by Next.js. Only import this from server routes.
 */
export const DOLPHIN_LOCAL_API_ORIGIN_ENV = "DOLPHIN_LOCAL_API_ORIGIN";

export function dolphinLocalApiV1Base(): string {
  const raw = (
    process.env[DOLPHIN_LOCAL_API_ORIGIN_ENV] ?? "http://127.0.0.1:3001"
  ).trim();
  const origin = raw.replace(/\/$/, "");
  return `${origin}/v1.0`;
}

export function localApiOriginLabel(): string {
  return (
    process.env[DOLPHIN_LOCAL_API_ORIGIN_ENV]?.trim() ??
    "http://127.0.0.1:3001"
  );
}

/** When Next.js binds `127.0.0.1:3001`, IPv4 hits the wrong process; Dolphin often still listens on `[::1]:3001`. */
export function dolphinLocalApiIpv6LoopbackUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname === "127.0.0.1" || u.hostname === "localhost") {
      u.hostname = "[::1]";
      return u.toString();
    }
  } catch {
    /* ignore */
  }
  return null;
}

function responseLooksLikeNextHtml(contentType: string, body: string): boolean {
  if (!contentType.includes("text/html")) return false;
  return (
    body.includes("missing required error components") ||
    body.includes("This page could not be found") ||
    body.includes("__NEXT_DATA__") ||
    body.includes("__next_f")
  );
}

/**
 * Fetch Dolphin Local API; if IPv4 loopback returns a Next.js HTML error page (port clash),
 * retry once against `[::1]` so automation keeps working without manual env edits.
 */
export async function fetchDolphinLocalApi(
  url: string,
  init?: RequestInit,
): Promise<Response> {
  const res = await fetch(url, init);
  if (res.ok) return res;

  const ct = res.headers.get("content-type") ?? "";
  const body = await res.text().catch(() => "");
  const fallbackUrl = dolphinLocalApiIpv6LoopbackUrl(url);
  if (fallbackUrl && responseLooksLikeNextHtml(ct, body)) {
    const retry = await fetch(fallbackUrl, init);
    if (retry.ok) return retry;
    const retryBody = await retry.text().catch(() => "");
    return new Response(retryBody, {
      status: retry.status,
      statusText: retry.statusText,
      headers: retry.headers,
    });
  }

  return new Response(body, {
    status: res.status,
    statusText: res.statusText,
    headers: res.headers,
  });
}

function isTypicalCloudServerlessHost(): boolean {
  return (
    process.env.VERCEL === "1" ||
    process.env.NETLIFY === "true" ||
    process.env.CF_PAGES === "1"
  );
}

function originHostIsLoopback(origin: string): boolean {
  try {
    const { hostname } = new URL(origin);
    return hostname === "localhost" || hostname === "127.0.0.1";
  } catch {
    return true;
  }
}

/**
 * Gmail automation uses Playwright + Dolphin Local API. On Vercel/Netlify/CF Pages
 * the Node process runs in the cloud, so it cannot reach Dolphin on your laptop.
 * Call at the start of POST /api/dolphin/login.
 */
export function assertDolphinAutomationHostAllowed(): void {
  if (process.env.DOLPHIN_ALLOW_REMOTE_AUTOMATION === "true") {
    return;
  }
  if (!isTypicalCloudServerlessHost()) {
    return;
  }
  const custom = process.env[DOLPHIN_LOCAL_API_ORIGIN_ENV]?.trim();
  if (!custom || originHostIsLoopback(custom)) {
    throw new Error(
      "Dolphin automation cannot run on this cloud host: Next.js runs on a remote server, so it cannot reach Dolphin Anty Local API (normally 127.0.0.1:3001) or CDP on your computer. Fix: run `npm run dev` (or `npm run start`) on the **same machine** where Dolphin Anty is open, and open this site from that machine (e.g. http://127.0.0.1:3000). Deployed Netlify/Vercel is only suitable for parts of the app that use the Dolphin **cloud** API; profile **launch + Playwright login** needs a local/self-hosted server. See .env.example (DOLPHIN_LOCAL_API_ORIGIN, DOLPHIN_ALLOW_REMOTE_AUTOMATION) for advanced tunnel setups.",
    );
  }
}
