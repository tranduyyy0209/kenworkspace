import type { IeltsExamHubStatus } from "@/lib/ielts-exam-progress-shared";

export function ieltsHubCardShellClass(
  status: IeltsExamHubStatus | null | undefined,
): string {
  switch (status) {
    case "in_progress":
      return "border-amber-400 bg-amber-50/50 shadow-amber-100/80 hover:border-amber-500 dark:border-amber-500 dark:bg-amber-950/30 dark:shadow-none";
    case "done_strong":
      return "border-emerald-500 bg-emerald-50/60 shadow-emerald-100/80 hover:border-emerald-600 dark:border-emerald-600 dark:bg-emerald-950/35 dark:shadow-none";
    case "done_mid":
      return "border-lime-500 bg-lime-50/50 shadow-lime-100/80 hover:border-lime-600 dark:border-lime-600 dark:bg-lime-950/30 dark:shadow-none";
    case "done_weak":
      return "border-orange-400 bg-orange-50/50 shadow-orange-100/80 hover:border-orange-500 dark:border-orange-500 dark:bg-orange-950/30 dark:shadow-none";
    default:
      return "border-zinc-200 bg-white hover:border-zinc-300 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:border-zinc-600";
  }
}

export function ieltsHubCardStatusBarClass(
  status: IeltsExamHubStatus,
): string {
  switch (status) {
    case "in_progress":
      return "border-amber-200 bg-amber-100 text-amber-950 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-100";
    case "done_strong":
      return "border-emerald-200 bg-emerald-100 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-100";
    case "done_mid":
      return "border-lime-200 bg-lime-100 text-lime-950 dark:border-lime-800 dark:bg-lime-950/55 dark:text-lime-100";
    case "done_weak":
      return "border-orange-200 bg-orange-100 text-orange-950 dark:border-orange-800 dark:bg-orange-950/60 dark:text-orange-100";
    default:
      return "border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200";
  }
}
