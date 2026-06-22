const LICHESS_ORIGIN = "https://lichess.org";
const PGN_CACHE_TTL_MS = 60 * 60 * 1000;

const studyPgnCache = new Map<string, { at: number; pgn: string }>();
const chapterPgnCache = new Map<string, { at: number; pgn: string }>();

function cacheKey(studyId: string, chapterId?: string): string {
  return chapterId ? `${studyId}/${chapterId}` : studyId;
}

/** Normalize Lichess study PGN so chess.js can parse it (glyph comments, adjacent `{}`). */
export function preprocessStudyPgn(pgn: string): string {
  let out = pgn.replace(/\{\s*\[%cal[^\}]*\]\s*\}/g, "");
  out = out.replace(/\{\s*\[%csl[^\}]*\]\s*\}/g, "");
  out = out.replace(/\}\s*\{/g, " ");
  return out;
}

export async function fetchLichessStudyPgn(studyId: string): Promise<string> {
  const cached = studyPgnCache.get(studyId);
  if (cached && Date.now() - cached.at < PGN_CACHE_TTL_MS) {
    return cached.pgn;
  }

  const res = await fetch(`${LICHESS_ORIGIN}/api/study/${studyId}.pgn`, {
    headers: { Accept: "application/x-chess-pgn" },
    next: { revalidate: 3600 },
  });

  if (!res.ok) {
    throw new Error(`Lichess study ${studyId}: ${res.status}`);
  }

  const pgn = await res.text();
  if (pgn.trimStart().startsWith("<!DOCTYPE")) {
    throw new Error("Study not public");
  }

  studyPgnCache.set(studyId, { at: Date.now(), pgn });
  return pgn;
}

export async function fetchLichessChapterPgn(
  studyId: string,
  chapterId: string,
): Promise<string> {
  const ck = cacheKey(studyId, chapterId);
  const cached = chapterPgnCache.get(ck);
  if (cached && Date.now() - cached.at < PGN_CACHE_TTL_MS) {
    return cached.pgn;
  }

  const res = await fetch(
    `${LICHESS_ORIGIN}/api/study/${studyId}/${chapterId}.pgn`,
    {
      headers: { Accept: "application/x-chess-pgn" },
      next: { revalidate: 3600 },
    },
  );

  if (!res.ok) {
    throw new Error(`Lichess chapter ${studyId}/${chapterId}: ${res.status}`);
  }

  const pgn = await res.text();
  if (pgn.trimStart().startsWith("<!DOCTYPE")) {
    throw new Error("Chapter not found");
  }

  chapterPgnCache.set(ck, { at: Date.now(), pgn });
  return pgn;
}

export async function fetchLichessStudiesByUsername(
  username: string,
): Promise<{ id: string; name: string; createdAt: number; updatedAt: number }[]> {
  const res = await fetch(`${LICHESS_ORIGIN}/api/study/by/${encodeURIComponent(username)}`, {
    headers: { Accept: "application/x-ndjson" },
    next: { revalidate: 300 },
  });

  if (!res.ok) {
    if (res.status === 404) return [];
    throw new Error(`Lichess user ${username}: ${res.status}`);
  }

  const text = await res.text();
  const items: { id: string; name: string; createdAt: number; updatedAt: number }[] = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const row = JSON.parse(trimmed) as {
        id?: string;
        name?: string;
        createdAt?: number;
        updatedAt?: number;
      };
      if (row.id && row.name) {
        items.push({
          id: row.id,
          name: row.name,
          createdAt: row.createdAt ?? 0,
          updatedAt: row.updatedAt ?? 0,
        });
      }
    } catch {
      // skip bad line
    }
  }
  return items;
}
