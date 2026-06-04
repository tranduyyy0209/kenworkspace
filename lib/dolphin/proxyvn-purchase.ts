import {
  PROXYVN_DEFAULT_LOAIPROXY,
  PROXYVN_MUAPROXY_URL,
  buildProxyVnPurchaseSearchParams,
  type ProxyVnBuyInput,
  type ProxyVnLoaiproxy,
} from "@/lib/dolphin/proxyvn";

const FIXED_SCHEME = "http://";

type ProxyVnPurchaseRow = {
  status?: number;
  proxy?: string;
  comen?: string;
  loaiproxy?: string;
};

export type ProxyVnPurchaseResult = {
  proxies: string[];
  loaiproxy: ProxyVnLoaiproxy;
  qty: number;
  days: number;
};

export type ProxyVnPurchaseError = {
  error: string;
  message: string;
  status: number;
  loaiproxy?: ProxyVnLoaiproxy;
  raw?: unknown;
};

function normalizeProxyLine(p: string): string {
  const t = p.trim();
  if (
    t.startsWith("http://") ||
    t.startsWith("https://") ||
    t.startsWith("socks5://")
  ) {
    return t;
  }
  return `${FIXED_SCHEME}${t}`;
}

export async function purchaseProxiesFromProxyVn(opts: {
  apiKey: string;
  proxyUser: string;
  proxyPass: string;
  qty: number;
  days: number;
  loaiproxy: ProxyVnLoaiproxy;
  loaiproxynhan?: string;
  type?: "HTTP" | "HTTPS";
  signal?: AbortSignal;
}): Promise<ProxyVnPurchaseResult | ProxyVnPurchaseError> {
  const params = buildProxyVnPurchaseSearchParams({
    apiKey: opts.apiKey,
    loaiproxy: opts.loaiproxy,
    qty: opts.qty,
    days: opts.days,
    user: opts.proxyUser,
    password: opts.proxyPass,
    loaiproxynhan: opts.loaiproxynhan,
    type: opts.type,
  });

  const url = `${PROXYVN_MUAPROXY_URL}?${params.toString()}`;

  let upstream: Response;
  try {
    upstream = await fetch(url, {
      method: "GET",
      cache: "no-store",
      signal: opts.signal,
    });
  } catch (e) {
    return {
      error: "upstream_fetch_failed",
      message: e instanceof Error ? e.message : "Upstream fetch failed.",
      status: 502,
    };
  }

  const text = await upstream.text().catch(() => "");
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* plain text error */
  }

  if (!upstream.ok) {
    return {
      error: "upstream_error",
      message: text.slice(0, 500) || `HTTP ${upstream.status}`,
      status: 502,
      loaiproxy: opts.loaiproxy,
    };
  }

  const arr = Array.isArray(json) ? (json as ProxyVnPurchaseRow[]) : [];
  const proxies = arr
    .filter((r) => r && r.status === 100 && typeof r.proxy === "string" && r.proxy.trim())
    .map((r) => normalizeProxyLine(r.proxy!));

  if (proxies.length === 0) {
    const comen =
      arr.find((r) => typeof r?.comen === "string")?.comen ??
      (typeof (json as { comen?: string })?.comen === "string"
        ? (json as { comen: string }).comen
        : undefined);
    return {
      error: "no_proxies_returned",
      message: comen || "Proxy.vn did not return any proxies.",
      status: 400,
      loaiproxy: opts.loaiproxy,
      raw: json ?? text.slice(0, 500),
    };
  }

  return {
    proxies,
    loaiproxy: opts.loaiproxy,
    qty: opts.qty,
    days: opts.days,
  };
}

export function readProxyVnEnv(
  overrides?: Pick<ProxyVnBuyInput, "user" | "password">,
): {
  apiKey: string;
  proxyUser: string;
  proxyPass: string;
} | null {
  const apiKey = process.env.PROXYVN_API_KEY?.trim();
  const proxyUser =
    overrides?.user?.trim() || process.env.PROXYVN_USER?.trim();
  const proxyPass =
    overrides?.password?.trim() || process.env.PROXYVN_PASSWORD?.trim();
  if (!apiKey || !proxyUser || !proxyPass) return null;
  return { apiKey, proxyUser, proxyPass };
}

export { PROXYVN_DEFAULT_LOAIPROXY };
