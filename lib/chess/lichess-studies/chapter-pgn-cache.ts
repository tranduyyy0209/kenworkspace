const TTL_MS = 60 * 60 * 1000;

const cache = new Map<string, { at: number; pgn: string }>();

function key(studyId: string, chapterId: string): string {
  return `${studyId}/${chapterId}`;
}

export function readCachedChapterPgn(studyId: string, chapterId: string): string | null {
  const hit = cache.get(key(studyId, chapterId));
  if (!hit || Date.now() - hit.at > TTL_MS) return null;
  return hit.pgn;
}

export function writeCachedChapterPgn(studyId: string, chapterId: string, pgn: string): void {
  cache.set(key(studyId, chapterId), { at: Date.now(), pgn });
}
