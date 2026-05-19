import type { ProxyVnLoaiproxy } from "@/lib/dolphin/proxyvn";

/** ISP lines used for Dolphin profiles (Preply + Gmail on one proxy). */
export const PREPLY_ISP_LOAIPROXY_TYPES = [
  "FPT",
  "VNPT",
  "Viettel",
] as const satisfies readonly ProxyVnLoaiproxy[];

export function pickRandomPreplyFallbackLoaiproxy(): ProxyVnLoaiproxy {
  const types = PREPLY_ISP_LOAIPROXY_TYPES;
  return types[Math.floor(Math.random() * types.length)]!;
}
