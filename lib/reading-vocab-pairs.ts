import { authFetch } from "@/lib/auth-context";

export type VocabPair = {
  passage: string;
  question: string;
  vi: string;
  part: number;
};

export async function fetchReadingVocabPairs(
  setId: string,
  testId: string,
): Promise<VocabPair[]> {
  try {
    const res = await authFetch(
      `/api/reading/vocab-pairs?setId=${encodeURIComponent(setId)}&testId=${encodeURIComponent(testId)}`,
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { pairs?: VocabPair[] };
    return Array.isArray(data.pairs) ? data.pairs : [];
  } catch {
    return [];
  }
}
