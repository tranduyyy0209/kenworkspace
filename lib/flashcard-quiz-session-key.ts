/** Keep under API `sessionKey` max (80) while staying unique per slot. */
export function compactQuizSessionKey(parts: {
  roundSeed: string;
  gen: number;
  slotIndex: number;
  cardId: string;
}): string {
  const seed = parts.roundSeed.replace(/[^a-zA-Z0-9_-]/g, "").slice(-16);
  const card = parts.cardId.replace(/-/g, "").slice(0, 12);
  const key = `${seed}-${parts.gen}-${parts.slotIndex}-${card}`;
  return key.length <= 80 ? key : key.slice(0, 80);
}
