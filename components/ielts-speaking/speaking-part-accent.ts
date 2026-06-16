export function speakingPartAccent(part: "1" | "2" | "3") {
  if (part === "2") {
    return {
      badge:
        "bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200",
      card: "border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900",
    };
  }
  if (part === "3") {
    return {
      badge:
        "bg-violet-100 text-violet-900 dark:bg-violet-950/50 dark:text-violet-200",
      card: "border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900",
    };
  }
  return {
    badge: "bg-sky-100 text-sky-900 dark:bg-sky-950/50 dark:text-sky-200",
    card: "border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900",
  };
}

export function speakingPartFromSegmentKind(
  kind: "part1" | "part2_prep" | "part2_speak" | "part3",
): "1" | "2" | "3" {
  if (kind === "part1") return "1";
  if (kind === "part3") return "3";
  return "2";
}
