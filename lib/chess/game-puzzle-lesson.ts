
const MATE_CP = 10_000;

/** What a game mistake cost, from the player's side. Mate scores are stored
 *  as ±10 000 cp, so they must never be shown as "lost ~95 pawns". */
type SwingSummary =
  | { kind: "getsMated" }
  | { kind: "missedMate" }
  | { kind: "pawns"; pawns: string }
  | { kind: "decisive" };

export function summarizeSwing(
  swingCp: number,
  evalBeforeCp: number | null | undefined,
  evalAfterCp: number | null | undefined,
  side: "w" | "b",
): SwingSummary {
  const sign = side === "w" ? 1 : -1;
  const before = evalBeforeCp == null ? null : evalBeforeCp * sign;
  const after = evalAfterCp == null ? null : evalAfterCp * sign;
  if (after != null && after <= -MATE_CP) return { kind: "getsMated" };
  if (before != null && before >= MATE_CP) return { kind: "missedMate" };
  // Unknown eval or a mate score we cannot attribute: no fake pawn count.
  if (swingCp >= MATE_CP / 2) return { kind: "decisive" };
  return { kind: "pawns", pawns: (swingCp / 100).toFixed(1) };
}
