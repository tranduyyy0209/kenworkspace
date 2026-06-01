/** Values for Proxy.vn `loaiproxy` (see proxy.vn purchase API / account UI). */
export const PROXYVN_LOAIPROXY_TYPES = [
  "Viettel",
  "FPT",
  "VNPT",
  "US",
  "DatacenterA",
  "DatacenterB",
  "DatacenterC",
  "GoiViettel",
  "GoiVNPT",
  "GoiDATACENTER",
] as const;

export type ProxyVnLoaiproxy = (typeof PROXYVN_LOAIPROXY_TYPES)[number];

/** Default when callers omit `loaiproxy` (ISP only — no 4G). */
export const PROXYVN_DEFAULT_LOAIPROXY: ProxyVnLoaiproxy = "DatacenterC";

/** Shared datacenter tier — only sent for datacenter-style products. */
export const PROXYVN_DEFAULT_LOAIPROXY_NHAN = "Share3";

export function isProxyVnLoaiproxy(value: string): value is ProxyVnLoaiproxy {
  return (PROXYVN_LOAIPROXY_TYPES as readonly string[]).includes(value);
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
  GoiViettel: "Gói Viettel",
  GoiVNPT: "Gói VNPT",
  GoiDATACENTER: "Gói datacenter",
};

/**
 * Proxy.vn ISP lines omit `loaiproxynhan`; datacenter packages use Share*.
 */
export function proxyVnDefaultLoaiproxynhan(
  loaiproxy: ProxyVnLoaiproxy,
): string | undefined {
  if (
    loaiproxy.startsWith("Datacenter") ||
    loaiproxy === "GoiDATACENTER"
  ) {
    return PROXYVN_DEFAULT_LOAIPROXY_NHAN;
  }
  return undefined;
}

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
  const nhan =
    opts.loaiproxynhan?.trim() || proxyVnDefaultLoaiproxynhan(opts.loaiproxy);
  if (nhan) {
    params.set("loaiproxynhan", nhan);
  }
  return params;
}

export const PROXYVN_MUAPROXY_URL = "https://proxy.vn/apiv2/muaproxy.php";
