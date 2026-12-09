/**
 * Instant dictionary entry (well under a second) without AI: definitions,
 * IPA, examples and synonyms from the Free Dictionary API (Wiktionary data,
 * api.dictionaryapi.dev, no key), Vietnamese from Google's public web
 * translator in dictionary mode. Rougher than the AI entry, which replaces
 * it in the add-word popup a few seconds later. Level is a placeholder.
 */
import type { DictionaryEntry, DictionarySense, PartOfSpeech } from "@/lib/types";

const POS: Record<string, PartOfSpeech> = {
  noun: "n",
  verb: "v",
  adjective: "adj",
  adverb: "adv",
  preposition: "prep",
  pronoun: "pron",
  conjunction: "conj",
  determiner: "det",
  article: "det",
  interjection: "interj",
  phrase: "phrase",
};

type FreeDictEntry = {
  word: string;
  phonetic?: string;
  phonetics?: { text?: string }[];
  meanings: {
    partOfSpeech: string;
    synonyms?: string[];
    antonyms?: string[];
    definitions: { definition: string; example?: string; synonyms?: string[]; antonyms?: string[] }[];
  }[];
};

async function fetchJson<T>(url: string, init?: RequestInit, timeoutMs = 2500): Promise<T | null> {
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Main Vietnamese translation plus short per-part-of-speech alternatives. */
async function fetchVietnamese(word: string): Promise<{ main: string; byPos: Record<string, string[]> }> {
  const j = await fetchJson<[Array<[string | null]> | null, Array<[string, string[]]> | null]>(
    `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=vi&dt=t&dt=bd&q=${encodeURIComponent(word)}`,
  );
  const main = (j?.[0] ?? []).map((s) => s?.[0] ?? "").join("").trim();
  const byPos: Record<string, string[]> = {};
  for (const [pos, terms] of j?.[1] ?? []) {
    // Long glosses are usually rare senses; keep 1–3 word ones.
    byPos[pos] = (terms ?? []).filter((t) => t.trim().split(/\s+/).length <= 3).slice(0, 2);
  }
  return { main: main.toLowerCase() === word.toLowerCase() ? "" : main, byPos };
}

function ipaOf(e: FreeDictEntry): string {
  const raw = e.phonetic || e.phonetics?.find((p) => p.text)?.text || "";
  const core = raw.replace(/^[/[]|[/\]]$/g, "").trim();
  return core ? `/${core}/` : "";
}

const uniq = (xs: string[], max: number) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))].slice(0, max);

export async function fetchInstantDictionaryEntry(word: string): Promise<DictionaryEntry | null> {
  const w = word.trim();
  const [dict, vi] = await Promise.all([
    fetchJson<FreeDictEntry[]>(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(w)}`),
    fetchVietnamese(w).catch(() => ({ main: "", byPos: {} as Record<string, string[]> })),
  ]);
  if (!dict?.length) return null;

  const ipa = dict.map(ipaOf).find(Boolean) ?? "";
  const byPos = new Map<PartOfSpeech, DictionarySense>();
  for (const e of dict) {
    for (const m of e.meanings) {
      const pos = POS[m.partOfSpeech] ?? "other";
      const def = m.definitions.find((d) => d.definition?.trim());
      if (!def || byPos.has(pos)) continue;
      // The main translation belongs to one part of speech: use it only where
      // Google lists it, or where that part of speech has nothing else.
      const viTerms = vi.byPos[m.partOfSpeech] ?? [];
      const mainHere = vi.main && (viTerms.length === 0 || viTerms.includes(vi.main));
      const vietnamese = uniq(mainHere ? [vi.main, ...viTerms] : viTerms, 2).join(", ");
      byPos.set(pos, {
        partOfSpeech: pos,
        level: "B1",
        ipaUs: ipa,
        meaning: def.definition.trim(),
        vietnamese,
        collocations: [],
        phrasalVerbs: [],
        synonyms: uniq([...(m.synonyms ?? []), ...m.definitions.flatMap((d) => d.synonyms ?? [])], 6),
        antonyms: uniq([...(m.antonyms ?? []), ...m.definitions.flatMap((d) => d.antonyms ?? [])], 4),
        examples: uniq(m.definitions.map((d) => d.example ?? ""), 2),
      });
    }
  }
  const senses = [...byPos.values()];
  return senses.length ? { word: dict[0]!.word || w, senses, wordFamily: [] } : null;
}
