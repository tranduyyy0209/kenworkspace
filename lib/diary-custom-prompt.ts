/** User-authored diary topic, broken into sub-questions + vocab by AI (local only, today only). */
import { localDateYmd } from "@/lib/diary-note-utils";

export type CustomPromptQuestion = {
  id: string;
  question: string;
  answered: boolean;
};

export type CustomDiaryPrompt = {
  topic: string;
  questions: CustomPromptQuestion[];
  vocab: string[];
};

const STORAGE_KEY = "diary-custom-prompt-v1";

function isCustomDiaryPrompt(raw: unknown): raw is CustomDiaryPrompt {
  if (!raw || typeof raw !== "object") return false;
  const o = raw as Record<string, unknown>;
  return (
    typeof o.topic === "string" &&
    Array.isArray(o.questions) &&
    Array.isArray(o.vocab)
  );
}

export function getCustomDiaryPrompt(): CustomDiaryPrompt | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isCustomDiaryPrompt(parsed)) return null;
    // A topic belongs to the day it was made for: a new day starts clean.
    if ((parsed as { date?: unknown }).date !== localDateYmd(new Date())) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    const { topic, questions, vocab } = parsed;
    return { topic, questions, vocab };
  } catch {
    return null;
  }
}

export function setCustomDiaryPrompt(prompt: CustomDiaryPrompt): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ ...prompt, date: localDateYmd(new Date()) }),
  );
}

export function clearCustomDiaryPrompt(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
}
