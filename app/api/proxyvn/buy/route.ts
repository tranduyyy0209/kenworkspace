import { NextResponse, type NextRequest } from "next/server";
import {
  PROXYVN_DEFAULT_LOAIPROXY,
  parseProxyVnBuyInput,
} from "@/lib/dolphin/proxyvn";
import {
  purchaseProxiesFromProxyVn,
  readProxyVnEnv,
} from "@/lib/dolphin/proxyvn-purchase";

export const runtime = "nodejs";

function buyInputFromSearchParams(sp: URLSearchParams): Record<string, unknown> {
  const raw: Record<string, unknown> = {};
  const loaiproxy = sp.get("loaiproxy");
  if (loaiproxy) raw.loaiproxy = loaiproxy;
  if (sp.has("qty")) raw.qty = sp.get("qty");
  if (sp.has("soluong")) raw.soluong = sp.get("soluong");
  if (sp.has("days")) raw.days = sp.get("days");
  if (sp.has("ngay")) raw.ngay = sp.get("ngay");
  const nhan = sp.get("loaiproxynhan");
  if (nhan) raw.loaiproxynhan = nhan;
  const type = sp.get("type");
  if (type) raw.type = type;
  const user = sp.get("user");
  if (user) raw.user = user;
  const password = sp.get("password");
  if (password) raw.password = password;
  return raw;
}

export async function POST(req: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }
  if (typeof rawBody !== "object" || rawBody === null) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }
  return purchaseFromProxyVn(
    parseProxyVnBuyInput(rawBody as Record<string, unknown>),
    req.signal,
  );
}

export async function GET(req: NextRequest) {
  return purchaseFromProxyVn(
    parseProxyVnBuyInput(buyInputFromSearchParams(req.nextUrl.searchParams)),
    req.signal,
  );
}

async function purchaseFromProxyVn(
  parsed: ReturnType<typeof parseProxyVnBuyInput>,
  signal?: AbortSignal,
) {
  if (!parsed.ok) {
    return NextResponse.json({ error: "invalid_query" }, { status: 400 });
  }

  const env = readProxyVnEnv(parsed.data);
  if (!env) {
    return NextResponse.json(
      {
        error: "missing_env",
        message:
          "Missing PROXYVN_API_KEY. Set PROXYVN_USER / PROXYVN_PASSWORD (or pass user & password in the request, e.g. random).",
      },
      { status: 500 },
    );
  }

  const { qty, days, loaiproxynhan, type } = parsed.data;
  const loaiproxy = parsed.data.loaiproxy ?? PROXYVN_DEFAULT_LOAIPROXY;
  const result = await purchaseProxiesFromProxyVn({
    ...env,
    qty,
    days,
    loaiproxy,
    loaiproxynhan,
    type,
    signal,
  });

  if ("error" in result) {
    return NextResponse.json(result, { status: result.status });
  }

  return NextResponse.json(result);
}
