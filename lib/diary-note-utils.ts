/** Local calendar date as YYYY-MM-DD (no UTC shift). */
export function localDateYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Short date for diary titles: "May 29" / "29 tháng 5" (no year, no weekday). */
export function formatDiaryDateShort(
  diaryYmd: string,
  locale: "en" | "vi",
): string {
  const parts = diaryYmd.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return diaryYmd;
  }
  const [y, m, d] = parts;
  const date = new Date(y!, m! - 1, d!);
  return date.toLocaleDateString(locale === "vi" ? "vi-VN" : "en-US", {
    month: "long",
    day: "numeric",
  });
}

/** Default diary title for new entries. */
export function formatDiaryDefaultTitle(
  diaryYmd: string,
  locale: "en" | "vi",
): string {
  return formatDiaryDateShort(diaryYmd, locale);
}

const DIARY_TITLE_SEP = " - ";

/** Keep ~2 plain words for the theme after the date. */
export function clampDiaryTitleTheme(raw: string, maxWords = 2): string {
  const cleaned = raw
    .trim()
    .replace(/^["']|["']$/g, "")
    .replace(/[.!?]+$/g, "")
    .replace(/\s+/g, " ");
  const words = cleaned.split(" ").filter(Boolean).slice(0, maxWords);
  if (words.length === 0) return "";
  return words
    .map((w) => {
      const lower = w.toLowerCase();
      if (lower === "ielts" || lower === "toefl") return lower.toUpperCase();
      if (lower.length <= 2) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

/** `May 29 - Health Struggle` */
export function buildDiaryTitledEntry(
  diaryYmd: string,
  theme: string,
  locale: "en" | "vi",
): string {
  const datePart = formatDiaryDateShort(diaryYmd, locale);
  const themePart = clampDiaryTitleTheme(theme, 2);
  if (!themePart) return datePart;
  return `${datePart}${DIARY_TITLE_SEP}${themePart}`;
}

/** Theme segment when title already uses `date - theme` shape. */
export function parseDiaryTitleTheme(
  title: string,
  diaryYmd: string | null,
  locale: "en" | "vi",
): string | null {
  const t = title.trim();
  if (!diaryYmd || !t.includes(DIARY_TITLE_SEP)) return null;
  const datePrefix = formatDiaryDateShort(diaryYmd, locale);
  if (!t.startsWith(`${datePrefix}${DIARY_TITLE_SEP}`)) return null;
  return t.slice(`${datePrefix}${DIARY_TITLE_SEP}`.length).trim() || null;
}

/** @deprecated Prefer {@link formatDiaryDefaultTitle}. Kept for legacy rows. */
export function formatDiaryTitle(
  diaryYmd: string,
  locale: "en" | "vi",
): string {
  const parts = diaryYmd.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return diaryYmd;
  }
  const [y, m, d] = parts;
  const date = new Date(y!, m! - 1, d!);
  return date.toLocaleDateString(locale === "vi" ? "vi-VN" : "en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

/** @deprecated Legacy list date with year. */
export function formatDiaryListDate(
  diaryYmd: string,
  locale: "en" | "vi",
): string {
  const parts = diaryYmd.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return diaryYmd;
  }
  const [y, m, d] = parts;
  const date = new Date(y!, m! - 1, d!);
  return date.toLocaleDateString(locale === "vi" ? "vi-VN" : "en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

/** Label shown in the diary list (custom title or date without weekday). */
export function diaryEntryListLabel(
  title: string,
  diaryYmd: string | null,
  locale: "en" | "vi",
): string {
  const trimmed = title.trim();
  if (trimmed && !isDefaultDiaryTitle(trimmed, diaryYmd, locale)) {
    return trimmed;
  }
  if (diaryYmd) {
    return formatDiaryDateShort(diaryYmd, locale);
  }
  return trimmed || "—";
}

/** True when title still matches an auto-generated date-only title for that day. */
export function isDefaultDiaryTitle(
  title: string,
  diaryYmd: string | null,
  locale: "en" | "vi",
): boolean {
  if (!diaryYmd) {
    return false;
  }
  const t = title.trim();
  return (
    t === formatDiaryDateShort(diaryYmd, locale) ||
    t === formatDiaryListDate(diaryYmd, locale) ||
    t === formatDiaryTitle(diaryYmd, locale)
  );
}

export function diaryMonthLabel(
  diaryYmd: string,
  locale: "en" | "vi",
): string {
  const parts = diaryYmd.split("-").map(Number);
  if (parts.length < 2 || parts.some((n) => !Number.isFinite(n))) {
    return diaryYmd;
  }
  const [y, m] = parts;
  const date = new Date(y!, m! - 1, 1);
  return date.toLocaleDateString(locale === "vi" ? "vi-VN" : "en-US", {
    month: "long",
    year: "numeric",
  });
}
