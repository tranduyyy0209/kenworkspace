/** Normalize IPA from API / user input for DB storage. */
export function normalizeFlashcardIpa(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s || /^n\/?a$/i.test(s)) return null;
  return s.slice(0, 80);
}

/** IPA input — same chrome as other flashcard fields; IPA-friendly font only. */
export const flashcardIpaInputClassName =
  "w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm leading-relaxed tracking-[0.02em] text-zinc-800 placeholder:text-zinc-400 focus:border-zinc-500 focus:outline-none dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:placeholder:text-zinc-500 [font-family:'Charis_SIL','Lucida_Sans_Unicode','Arial_Unicode_MS','Segoe_UI',system-ui,sans-serif]";

/** Inline IPA in headings (no separate chip). */
export const flashcardIpaDisplayClassName =
  "font-normal tracking-[0.02em] [font-family:'Charis_SIL','Lucida_Sans_Unicode','Arial_Unicode_MS','Segoe_UI',system-ui,sans-serif]";
