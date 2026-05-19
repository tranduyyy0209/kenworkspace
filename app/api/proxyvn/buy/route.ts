import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  PROXYVN_DEFAULT_LOAIPROXY,
  PROXYVN_LOAIPROXY_TYPES,
} from "@/lib/dolphin/proxyvn";
import {
  purchaseProxiesFromProxyVn,
  readProxyVnEnv,
} from "@/lib/dolphin/proxyvn-purchase";

export const runtime = "nodejs";

const bodySchema = z.object({
  qty: z.number().int().min(1).max(50).default(1),
  days: z.number().int().min(1).max(365).default(1),
  loaiproxy: z.enum(PROXYVN_LOAIPROXY_TYPES).optional(),
  loaiproxynhan: z.string().trim().min(1).max(48).optional(),
});

export async function POST(req: NextRequest) {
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
  return purchaseFromProxyVn(parsed.data, req.signal);
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const parsed = bodySchema.safeParse({
    loaiproxy: sp.get("loaiproxy") ?? undefined,
    qty: sp.has("qty") ? Number.parseInt(sp.get("qty")!, 10) : undefined,
    days: sp.has("days") ? Number.parseInt(sp.get("days")!, 10) : undefined,
    loaiproxynhan: sp.get("loaiproxynhan") ?? undefined,
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_query" }, { status: 400 });
  }
  return purchaseFromProxyVn(parsed.data, req.signal);
}

async function purchaseFromProxyVn(
  body: z.infer<typeof bodySchema>,
  signal?: AbortSignal,
) {
  const env = readProxyVnEnv();
  if (!env) {
    return NextResponse.json(
      {
        error: "missing_env",
        message:
          "Missing PROXYVN_API_KEY / PROXYVN_USER / PROXYVN_PASSWORD env vars.",
      },
      { status: 500 },
    );
  }

  const { qty, days, loaiproxynhan } = body;
  const loaiproxy = body.loaiproxy ?? PROXYVN_DEFAULT_LOAIPROXY;
  const result = await purchaseProxiesFromProxyVn({
    ...env,
    qty,
    days,
    loaiproxy,
    loaiproxynhan,
    signal,
  });

  if ("error" in result) {
    return NextResponse.json(result, { status: result.status });
  }

  return NextResponse.json(result);
}
