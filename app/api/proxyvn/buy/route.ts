import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

export const runtime = "nodejs";

const bodySchema = z.object({
  qty: z.number().int().min(1).max(50).default(2),
  days: z.number().int().min(1).max(365).default(1),
});

type ProxyVnPurchaseRow = {
  status?: number;
  proxy?: string;
  comen?: string;
};

function env(name: string): string | null {
  const v = process.env[name]?.trim();
  return v ? v : null;
}

const FIXED_LOAIPROXY = "DatacenterB";
const FIXED_LOAIPROXY_NHAN = "Share3";
const FIXED_TYPE = "HTTP" as const;
const FIXED_SCHEME = "http://";

export async function POST(req: NextRequest) {
  const apiKey = env("PROXYVN_API_KEY");
  const proxyUser = env("PROXYVN_USER");
  const proxyPass = env("PROXYVN_PASSWORD");
  if (!apiKey || !proxyUser || !proxyPass) {
    return NextResponse.json(
      {
        error: "missing_env",
        message:
          "Missing PROXYVN_API_KEY / PROXYVN_USER / PROXYVN_PASSWORD env vars.",
      },
      { status: 500 },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const { qty, days } = parsed.data;
  const params = new URLSearchParams();
  params.set("loaiproxy", FIXED_LOAIPROXY);
  params.set("key", apiKey);
  params.set("soluong", String(qty));
  params.set("ngay", String(days));
  params.set("type", FIXED_TYPE);
  params.set("user", proxyUser);
  params.set("password", proxyPass);
  params.set("loaiproxynhan", FIXED_LOAIPROXY_NHAN);

  const url = `https://proxy.vn/apiv2/muaproxy.php?${params.toString()}`;

  let upstream: Response;
  try {
    upstream = await fetch(url, {
      method: "GET",
      cache: "no-store",
      signal: req.signal,
    });
  } catch (e) {
    return NextResponse.json(
      {
        error: "upstream_fetch_failed",
        message: e instanceof Error ? e.message : "Upstream fetch failed.",
      },
      { status: 502 },
    );
  }

  const text = await upstream.text().catch(() => "");
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    // some upstream errors return plain text
  }

  if (!upstream.ok) {
    return NextResponse.json(
      { error: "upstream_error", status: upstream.status, body: text.slice(0, 500) },
      { status: 502 },
    );
  }

  const arr = Array.isArray(json) ? (json as ProxyVnPurchaseRow[]) : [];
  const proxies = arr
    .filter((r) => r && r.status === 100 && typeof r.proxy === "string" && r.proxy.trim())
    .map((r) => r.proxy!.trim())
    .map((p) =>
      p.startsWith("http://") ||
      p.startsWith("https://") ||
      p.startsWith("socks5://")
        ? p
        : `${FIXED_SCHEME}${p}`,
    );

  if (proxies.length === 0) {
    const comen =
      arr.find((r) => typeof r?.comen === "string")?.comen ??
      (typeof (json as any)?.comen === "string" ? (json as any).comen : undefined);
    return NextResponse.json(
      {
        error: "no_proxies_returned",
        message: comen || "Proxy.vn did not return any proxies.",
        raw: json ?? text.slice(0, 500),
      },
      { status: 400 },
    );
  }

  return NextResponse.json({ proxies });
}

