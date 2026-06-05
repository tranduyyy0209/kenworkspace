export function speakingPartAccent(part: "1" | "2" | "3") {
  if (part === "2") {
    return {
      badge:
        "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
      card:
        "border-amber-200 bg-amber-50/60 dark:border-amber-800 dark:bg-amber-950/30",
    };
  }
  if (part === "3") {
    return {
      badge:
        "bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300",
      card:
        "border-violet-200 bg-violet-50/40 dark:border-violet-800 dark:bg-violet-950/25",
    };
  }
  return {
    badge: "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300",
    card: "border-zinc-200 bg-zinc-50/70 dark:border-zinc-700 dark:bg-zinc-800/50",
  };
}

export function speakingPartFromSegmentKind(
  kind: "part1" | "part2_prep" | "part2_speak" | "part3",
): "1" | "2" | "3" {
  if (kind === "part1") return "1";
  if (kind === "part3") return "3";
  return "2";
}
