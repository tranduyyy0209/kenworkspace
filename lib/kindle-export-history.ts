import { appLocalDateYmd } from "@/lib/app-timezone";

/** `hbr` kept for legacy export-history rows only. */
export type KindleExportHistorySource = "engoo" | "guardian" | "hbr" | "bongda" | "vnexpress";

export type KindleExportHistoryItem = {
  title: string;
  url: string;
  source: KindleExportHistorySource;
};

export type KindleExportHistoryRecord = {
  id: string;
  exportedAtIso: string;
  filename: string;
  items: KindleExportHistoryItem[];
};

export const KINDLE_EXPORT_HISTORY_STORAGE_KEY =
  "ken-kindle-export-history-v1";
const MAX_RECORDS = 200;

export const KINDLE_EXPORT_HISTORY_UPDATED_EVENT =
  "ken-kindle-export-history-updated";

function randomId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function loadKindleExportHistory(): KindleExportHistoryRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(KINDLE_EXPORT_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed as KindleExportHistoryRecord[];
  } catch {
    return [];
  }
}

export function appendKindleExportRecord(
  record: Omit<KindleExportHistoryRecord, "id">,
): void {
  if (typeof window === "undefined") return;
  try {
    const prev = loadKindleExportHistory();
    const next: KindleExportHistoryRecord[] = [
      { ...record, id: randomId() },
      ...prev,
    ].slice(0, MAX_RECORDS);
    localStorage.setItem(
      KINDLE_EXPORT_HISTORY_STORAGE_KEY,
      JSON.stringify(next),
    );
    window.dispatchEvent(new Event(KINDLE_EXPORT_HISTORY_UPDATED_EVENT));
  } catch {
    /* quota / private mode */
  }
}

export function clearKindleExportHistory(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(KINDLE_EXPORT_HISTORY_STORAGE_KEY);
    window.dispatchEvent(new Event(KINDLE_EXPORT_HISTORY_UPDATED_EVENT));
  } catch {
    /* ignore */
  }
}

/** Calendar day YYYY-MM-DD in app timezone */
export function kindleExportCalendarDay(iso: string): string {
  try {
    return appLocalDateYmd(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}
