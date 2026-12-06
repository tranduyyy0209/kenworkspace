/**
 * Single source of truth for `/news?src=` hub routing.
 *
 * - `engoo` — Engoo-style Daily News home (cards + lessons).
 * - `guardian` — Guardian hub (`gsection` / football tabs).
 * - `exports` — Kindle EPUB export history (local).
 * - `bongda` — bongda.com.vn football news, translated to English.
 * - `vnexpress` — vnexpress.net (Vietnam news), translated to English.
 *
 * Legacy: `/news` with no `src` is treated as **engoo** so old links keep working.
 * Unknown tokens (including retired `hbr`) fall back to Engoo.
 */

export type DailyNewsHubSrc = "engoo" | "guardian" | "exports" | "bongda" | "vnexpress";

export function parseDailyNewsHubSrc(
    raw: string | null | undefined,
): DailyNewsHubSrc {
    const s = raw?.trim().toLowerCase();
    if (s === "guardian") return "guardian";
    if (s === "exports") return "exports";
    if (s === "bongda") return "bongda";
    if (s === "vnexpress") return "vnexpress";
    if (s === "engoo" || s === "" || s == null) return "engoo";
    // Unknown tokens — stay on Engoo hub instead of a blank/wrong panel.
    return "engoo";
}

/** Canonical hub URL with explicit source (sidebar, tasks, “back” links). */
export function dailyNewsHubHref(src: DailyNewsHubSrc): string {
    return `/news?src=${src}`;
}
