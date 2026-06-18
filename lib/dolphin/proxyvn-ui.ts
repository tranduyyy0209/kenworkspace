import {
  normalizeProxyVnLoaiproxy,
  PROXYVN_DEFAULT_LOAIPROXY,
  PROXYVN_LOAIPROXY_LABELS,
  type ProxyVnLoaiproxy,
} from "@/lib/dolphin/proxyvn";

export const DOLPHIN_PROXY_LOAIPROXY_STORAGE_KEY =
  "kfc-dolphin-proxy-loaiproxy-v1";

export function loadSavedProxyLoaiproxy(): ProxyVnLoaiproxy {
  if (typeof window === "undefined") return PROXYVN_DEFAULT_LOAIPROXY;
  try {
    const saved = localStorage.getItem(DOLPHIN_PROXY_LOAIPROXY_STORAGE_KEY);
    if (saved) {
      const normalized = normalizeProxyVnLoaiproxy(saved);
      if (normalized) return normalized;
    }
  } catch {
    /* ignore */
  }
  return PROXYVN_DEFAULT_LOAIPROXY;
}

export function saveProxyLoaiproxy(value: ProxyVnLoaiproxy): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(DOLPHIN_PROXY_LOAIPROXY_STORAGE_KEY, value);
  } catch {
    /* quota / private mode */
  }
}

export const PROXYVN_LOAIPROXY_GROUPS: {
  label: string;
  types: ProxyVnLoaiproxy[];
}[] = [
  {
    label: "USA & Datacenter",
    types: ["US", "DatacenterA", "DatacenterB", "DatacenterC"],
  },
  {
    label: "ISP",
    types: ["FPT", "VNPT", "Viettel"],
  },
  {
    label: "Mobile (4G)",
    types: ["4Gvinaphone"],
  },
  {
    label: "Packages",
    types: ["GoiDATACENTER"],
  },
];

/** Short English labels for compact proxy-type dropdown. */
export const PROXYVN_LOAIPROXY_SHORT_LABELS: Record<ProxyVnLoaiproxy, string> = {
  Viettel: "Viettel",
  FPT: "FPT",
  VNPT: "VNPT",
  US: "US",
  DatacenterA: "DC A",
  DatacenterB: "DC B",
  DatacenterC: "DC C",
  "4Gvinaphone": "4G Vinaphone",
  GoiDATACENTER: "DC pack",
};

export function proxyLoaiproxyLabel(type: ProxyVnLoaiproxy): string {
  return PROXYVN_LOAIPROXY_SHORT_LABELS[type] ?? PROXYVN_LOAIPROXY_LABELS[type];
}
