/** Values for Proxy.vn `loaiproxy` (see proxy.vn purchase API / account UI). */
export const PROXYVN_LOAIPROXY_TYPES = [
  "Viettel",
  "FPT",
  "VNPT",
  "US",
  "DatacenterA",
  "DatacenterB",
  "DatacenterC",
  /** Mobile 4G — Proxy.vn API value (Vinaphone only). */
  "4Gvinaphone",
  "GoiDATACENTER",
] as const;

export type ProxyVnLoaiproxy = (typeof PROXYVN_LOAIPROXY_TYPES)[number];

/** Default when callers omit `loaiproxy`. */
export const PROXYVN_DEFAULT_LOAIPROXY: ProxyVnLoaiproxy = "US";

export function isProxyVnLoaiproxy(value: string): value is ProxyVnLoaiproxy {
  return (PROXYVN_LOAIPROXY_TYPES as readonly string[]).includes(value);
}

/** Map deprecated UI values → current Proxy.vn `loaiproxy` param. */
export function normalizeProxyVnLoaiproxy(value: string): ProxyVnLoaiproxy | null {
  const v = value.trim();
  if (v === "GoiVNPT" || v === "GoiViettel") return "4Gvinaphone";
  return isProxyVnLoaiproxy(v) ? v : null;
}

/** Short labels for the Dolphin bulk-create proxy type dropdown. */
export const PROXYVN_LOAIPROXY_LABELS: Record<ProxyVnLoaiproxy, string> = {
  Viettel: "Viettel",
  FPT: "FPT",
  VNPT: "VNPT",
  US: "US",
  DatacenterA: "Datacenter A",
  DatacenterB: "Datacenter B",
  DatacenterC: "Datacenter C",
  "4Gvinaphone": "4G Vinaphone",
  GoiDATACENTER: "Gói datacenter",
};

/** Optional package tier — only when Proxy.vn account requires it (not sent by default). */
export function buildProxyVnPurchaseSearchParams(opts: {
  apiKey: string;
  loaiproxy: ProxyVnLoaiproxy;
  qty: number;
  days: number;
  user: string;
  password: string;
  loaiproxynhan?: string;
  type?: "HTTP" | "HTTPS";
}): URLSearchParams {
  const params = new URLSearchParams();
  params.set("loaiproxy", opts.loaiproxy);
  params.set("key", opts.apiKey);
  params.set("soluong", String(opts.qty));
  params.set("ngay", String(opts.days));
  params.set("type", opts.type ?? "HTTP");
  params.set("user", opts.user);
  params.set("password", opts.password);
  const nhan = opts.loaiproxynhan?.trim();
  if (nhan) {
    params.set("loaiproxynhan", nhan);
  }
  return params;
}

export const PROXYVN_MUAPROXY_URL = "https://proxy.vn/apiv2/muaproxy.php";

/** Normalized input for `/api/proxyvn/buy` (accepts Proxy.vn query names). */
export type ProxyVnBuyInput = {
  loaiproxy?: ProxyVnLoaiproxy;
  qty: number;
  days: number;
  loaiproxynhan?: string;
  type?: "HTTP" | "HTTPS";
  user?: string;
  password?: string;
};

export function parseProxyVnBuyInput(
  raw: Record<string, unknown>,
): { ok: true; data: ProxyVnBuyInput } | { ok: false } {
  const loaiproxyRaw =
    typeof raw.loaiproxy === "string" ? raw.loaiproxy.trim() : "";
  const loaiproxy = loaiproxyRaw
    ? normalizeProxyVnLoaiproxy(loaiproxyRaw) ?? undefined
    : undefined;

  const qtyRaw = raw.qty ?? raw.soluong;
  const daysRaw = raw.days ?? raw.ngay;
  const qty =
    qtyRaw === undefined
      ? 1
      : typeof qtyRaw === "number"
        ? qtyRaw
        : Number.parseInt(String(qtyRaw), 10);
  const days =
    daysRaw === undefined
      ? 1
      : typeof daysRaw === "number"
        ? daysRaw
        : Number.parseInt(String(daysRaw), 10);

  if (
    !Number.isFinite(qty) ||
    qty < 1 ||
    qty > 50 ||
    !Number.isFinite(days) ||
    days < 1 ||
    days > 365
  ) {
    return { ok: false };
  }

  const loaiproxynhan =
    typeof raw.loaiproxynhan === "string" && raw.loaiproxynhan.trim()
      ? raw.loaiproxynhan.trim().slice(0, 48)
      : undefined;

  const typeRaw =
    typeof raw.type === "string" ? raw.type.trim().toUpperCase() : "";
  const type: "HTTP" | "HTTPS" | undefined =
    typeRaw === "HTTP" || typeRaw === "HTTPS" ? typeRaw : undefined;

  const user =
    typeof raw.user === "string" && raw.user.trim()
      ? raw.user.trim().slice(0, 64)
      : undefined;
  const password =
    typeof raw.password === "string" && raw.password.trim()
      ? raw.password.trim().slice(0, 64)
      : undefined;

  return {
    ok: true,
    data: {
      loaiproxy,
      qty,
      days,
      loaiproxynhan,
      type,
      user,
      password,
    },
  };
}
