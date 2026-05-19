const WINDOW_MS = 60_000;
const MAX_REQUESTS = 40;

const hitsByUser = new Map<string, number[]>();

export function checkFlashcardQuizRateLimit(userId: string): {
  ok: boolean;
  retryAfterMs?: number;
} {
  const now = Date.now();
  const prev = hitsByUser.get(userId) ?? [];
  const recent = prev.filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_REQUESTS) {
    const oldest = recent[0] ?? now;
    return { ok: false, retryAfterMs: Math.max(1000, WINDOW_MS - (now - oldest)) };
  }
  recent.push(now);
  hitsByUser.set(userId, recent);
  return { ok: true };
}
