import { sanitizeMcOptionLabel } from "@/lib/flashcard-display";

type GapCategory =
  | "place_vehicle"
  | "place_general"
  | "person"
  | "event_time"
  | "action"
  | "abstract"
  | "general";

const CLUSTERS: Record<GapCategory, readonly string[]> = {
  place_vehicle: [
    "gas station",
    "gasoline station",
    "petrol station",
    "garage",
    "parking lot",
    "repair shop",
    "service station",
    "fuel station",
    "rest stop",
  ],
  place_general: [
    "office",
    "store",
    "hospital",
    "school",
    "library",
    "restaurant",
    "hotel",
    "station",
  ],
  person: [
    "colleague",
    "neighbor",
    "manager",
    "teacher",
    "friend",
    "stranger",
    "customer",
  ],
  event_time: [
    "meeting",
    "deadline",
    "holiday",
    "conference",
    "appointment",
    "celebration",
    "anniversary",
  ],
  action: [
    "check in",
    "sign up",
    "fill out",
    "look into",
    "carry on",
    "set up",
  ],
  abstract: [
    "problem",
    "solution",
    "advantage",
    "risk",
    "opportunity",
    "difference",
  ],
  general: [
    "option",
    "method",
    "result",
    "reason",
    "example",
    "issue",
  ],
};

function normalizeKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/\/[^/]+\//g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function shuffle<T>(arr: readonly T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export function inferPassageGapCategory(
  before: string,
  after: string,
  correct: string,
): GapCategory {
  const ctx = `${before} ${after}`.toLowerCase();
  const c = correct.toLowerCase();

  if (
    /fill up|refuel|fuel|petrol|gas\b|car|vehicle|tank|motor/.test(ctx) ||
    (/stopped at|pull into|went to the/.test(ctx) &&
      /car|truck|vehicle|fuel/.test(ctx))
  ) {
    return "place_vehicle";
  }
  if (
    /stopped at|went to the|arrived at|visited the|at the/.test(ctx) &&
    /station|store|shop|office|building/.test(c)
  ) {
    return "place_general";
  }
  if (/who|whom|person|people|he |she |they /.test(ctx)) return "person";
  if (
    /anniversary|birthday|holiday|meeting|deadline|date|year|day\b/.test(ctx)
  ) {
    return "event_time";
  }
  if (/\bto\s+\w+/.test(ctx) && /\b(to|need to|had to)\s*$/.test(before.trim())) {
    return "action";
  }
  if (/the\s+\w+\s+(is|was|are|were)\b/.test(ctx)) return "abstract";
  return "general";
}

/**
 * Same semantic field as the blank — not random words from the learner's saved list.
 */
export function pickPassageCategoryDistractors(
  correct: string,
  surround: { before: string; after: string },
  count = 3,
): string[] {
  const clean = sanitizeMcOptionLabel(correct);
  const banned = new Set<string>([normalizeKey(clean)]);
  const category = inferPassageGapCategory(
    surround.before,
    surround.after,
    clean,
  );
  const pool = shuffle(CLUSTERS[category]);
  const out: string[] = [];

  for (const candidate of pool) {
    const label = sanitizeMcOptionLabel(candidate);
    const key = normalizeKey(label);
    if (!key || banned.has(key)) continue;
    banned.add(key);
    out.push(label);
    if (out.length >= count) break;
  }

  if (out.length < count) {
    for (const candidate of shuffle(CLUSTERS.general)) {
      const label = sanitizeMcOptionLabel(candidate);
      const key = normalizeKey(label);
      if (!key || banned.has(key)) continue;
      banned.add(key);
      out.push(label);
      if (out.length >= count) break;
    }
  }

  return out;
}
