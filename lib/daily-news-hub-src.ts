/**
 * Single source of truth for `/news?src=` hub routing.
 *
 * - `engoo` — Engoo-style Daily News home (cards + lessons).
 * - `guardian` — Guardian hub (`gsection` / football tabs).
 * - `hbr` — Harvard Business Review hub.
 * - `exports` — Kindle EPUB export history (local).
 *
 * Legacy: `/news` with no `src` is treated as **engoo** so old links keep working.
 */

export type DailyNewsHubSrc = "engoo" | "guardian" | "hbr" | "exports";

export function parseDailyNewsHubSrc(
    raw: string | null | undefined,
): DailyNewsHubSrc {
    const s = raw?.trim().toLowerCase();
    if (s === "guardian") return "guardian";
    if (s === "hbr") return "hbr";
    if (s === "exports") return "exports";
    if (s === "engoo" || s === "" || s == null) return "engoo";
    // Unknown tokens — stay on Engoo hub instead of a blank/wrong panel.
    return "engoo";
}

/** Canonical hub URL with explicit source (sidebar, tasks, “back” links). */
export function dailyNewsHubHref(src: DailyNewsHubSrc): string {
    return `/news?src=${src}`;
}
