/** Shared limits for POST /api/flashcards/generate-quiz (client + server). */
export const GENERATE_QUIZ_POOL_HINTS_MAX = 10;

export type GenerateQuizRequestBody = {
  card: {
    word: string;
    definition?: string;
    example?: string;
    partOfSpeech?: string;
  };
  poolHints?: { word: string; definition?: string }[];
  sessionKey?: string;
  passageOnly?: boolean;
  orderOnly?: boolean;
  practiceFast?: boolean;
};

export function stripQuizHtml(s: string): string {
  return s
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function truncateOptional(s: string, max: number): string | undefined {
  const t = s.trim();
  if (!t) return undefined;
  return t.length <= max ? t : t.slice(0, max);
}

/** Coerce oversized client payloads before Zod (practice hub sends 24 pool hints + long HTML glosses). */
export function sanitizeGenerateQuizRequestBody(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const body = raw as Record<string, unknown>;
  const cardRaw =
    body.card && typeof body.card === "object" && !Array.isArray(body.card)
      ? (body.card as Record<string, unknown>)
      : {};

  const word = stripQuizHtml(String(cardRaw.word ?? "")).slice(0, 120);
  const definition = truncateOptional(
    stripQuizHtml(String(cardRaw.definition ?? "")),
    1200,
  );
  const example = truncateOptional(
    stripQuizHtml(String(cardRaw.example ?? "")),
    2000,
  );
  const partOfSpeech = truncateOptional(
    stripQuizHtml(String(cardRaw.partOfSpeech ?? "")),
    40,
  );

  let poolHints: { word: string; definition?: string }[] | undefined;
  if (Array.isArray(body.poolHints)) {
    poolHints = body.poolHints
      .slice(0, GENERATE_QUIZ_POOL_HINTS_MAX)
      .map((h) => {
        if (!h || typeof h !== "object" || Array.isArray(h)) return null;
        const row = h as Record<string, unknown>;
        const hintWord = stripQuizHtml(String(row.word ?? "")).slice(0, 120);
        if (!hintWord) return null;
        const hintDef = truncateOptional(
          stripQuizHtml(String(row.definition ?? "")),
          400,
        );
        return hintDef
          ? { word: hintWord, definition: hintDef }
          : { word: hintWord };
      })
      .filter((h): h is { word: string; definition?: string } => h !== null);
    if (poolHints.length === 0) poolHints = undefined;
  }

  const sessionKey = truncateOptional(String(body.sessionKey ?? ""), 80);

  return {
    card: {
      word,
      ...(definition ? { definition } : {}),
      ...(example ? { example } : {}),
      ...(partOfSpeech ? { partOfSpeech } : {}),
    },
    ...(poolHints ? { poolHints } : {}),
    ...(sessionKey ? { sessionKey } : {}),
    ...(body.passageOnly === true ? { passageOnly: true } : {}),
    ...(body.orderOnly === true ? { orderOnly: true } : {}),
    ...(body.practiceFast === true ? { practiceFast: true } : {}),
  };
}
