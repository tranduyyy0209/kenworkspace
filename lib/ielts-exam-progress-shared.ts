import type { Highlight } from "@/components/ielts";

export type IeltsExamHubStatus =
  | "not_started"
  | "in_progress"
  | "done_weak"
  | "done_mid"
  | "done_strong";

export type IeltsExamProgressEntry = {
  setId: string;
  testId: string;
  answers: Record<number, string>;
  partsCompleted: number;
  submittedAt: string | null;
  everSubmittedAt?: string | null;
  completedSectionKeys?: string[];
  correctCount: number | null;
  totalCount: number | null;
  band: number | null;
  updatedAt: string;
};

export function parseStoredAnswers(
  raw: Record<string, string> | Record<number, string> | null | undefined,
): Record<number, string> {
  if (!raw || typeof raw !== "object") return {};
  const out: Record<number, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    const n = Number(k);
    if (Number.isFinite(n) && typeof v === "string") {
      out[n] = v;
    }
  }
  return out;
}

export function serializeAnswers(
  answers: Record<number, string>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(answers)) {
    if ((v ?? "").trim() !== "") {
      out[String(k)] = v;
    }
  }
  return out;
}

/** Validate a stored highlights jsonb array, dropping malformed entries. */
export function parseHighlights(raw: unknown): Highlight[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (h): h is Highlight =>
      h != null &&
      typeof h === "object" &&
      typeof (h as Highlight).id === "string" &&
      typeof (h as Highlight).segmentId === "string" &&
      typeof (h as Highlight).start === "number" &&
      typeof (h as Highlight).end === "number",
  );
}

export function countCompletedParts(mask: number, partCount: number): number {
  let n = 0;
  for (let i = 0; i < partCount; i++) {
    if (mask & (1 << i)) n++;
  }
  return n;
}

export function countAnsweredQuestions(
  answers: Record<number, string>,
): number {
  return Object.keys(answers).filter(
    (k) => (answers[Number(k)] ?? "").trim() !== "",
  ).length;
}

export function getIeltsExamHubStatus(
  entry: IeltsExamProgressEntry | undefined,
): IeltsExamHubStatus {
  if (!entry) return "not_started";
  const completedAt = entry.everSubmittedAt ?? entry.submittedAt;
  const hasStoredResult =
    entry.correctCount != null &&
    entry.totalCount != null &&
    entry.band != null;
  if (completedAt || hasStoredResult) {
    const band = entry.band;
    if (band != null && band >= 7.5) return "done_strong";
    if (band != null && band >= 6) return "done_mid";
    return "done_weak";
  }
  const hasWork =
    countAnsweredQuestions(entry.answers) > 0 ||
    entry.partsCompleted > 0;
  return hasWork ? "in_progress" : "not_started";
}

export function ieltsExamHubRowClass(status: IeltsExamHubStatus): string {
  switch (status) {
    case "in_progress":
      return "border-amber-400/80 bg-amber-50 text-amber-950 hover:bg-amber-100/90 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-100 dark:hover:bg-amber-950/60";
    case "done_strong":
      return "border-emerald-500/80 bg-emerald-50 text-emerald-950 hover:bg-emerald-100/90 dark:border-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-100 dark:hover:bg-emerald-950/60";
    case "done_mid":
      return "border-lime-500/80 bg-lime-50 text-lime-950 hover:bg-lime-100/90 dark:border-lime-600 dark:bg-lime-950/35 dark:text-lime-100 dark:hover:bg-lime-950/55";
    case "done_weak":
      return "border-orange-500/80 bg-orange-50 text-orange-950 hover:bg-orange-100/90 dark:border-orange-600 dark:bg-orange-950/40 dark:text-orange-100 dark:hover:bg-orange-950/60";
    default:
      return "border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700";
  }
}

export function ieltsExamHubBadgeClass(status: IeltsExamHubStatus): string {
  switch (status) {
    case "in_progress":
      return "text-amber-700 dark:text-amber-300";
    case "done_strong":
      return "font-semibold text-emerald-700 dark:text-emerald-300";
    case "done_mid":
      return "font-semibold text-lime-800 dark:text-lime-300";
    case "done_weak":
      return "font-semibold text-orange-700 dark:text-orange-300";
    default:
      return "text-zinc-500 dark:text-zinc-400";
  }
}
