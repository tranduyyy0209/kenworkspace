// Browser-side fetch of one test's slice of the big bundled IELTS data
// (see app/api/ielts-test-data). Memoised per kind+test for the session.

export type IeltsTestDataKind =
  | "listening-evidence"
  | "reading-evidence"
  | "listening-transcript"
  | "listening-playback";

const cache = new Map<string, Promise<unknown>>();

export function isBrowser(): boolean {
  return typeof window !== "undefined";
}

export function fetchIeltsTestData<T>(
  kind: IeltsTestDataKind,
  setId: string,
  testId: string,
): Promise<T | null> {
  const key = `${kind}|${setId}|${testId}`;
  let p = cache.get(key);
  if (!p) {
    const qs = new URLSearchParams({ kind, setId, testId });
    p = fetch(`/api/ielts-test-data?${qs}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`ielts-test-data ${kind} ${res.status}`);
        const json = (await res.json()) as { data: T | null };
        return json.data ?? null;
      })
      .catch((err) => {
        cache.delete(key); // allow retry
        console.warn("[ielts-test-data]", err);
        return null;
      });
    cache.set(key, p);
  }
  return p as Promise<T | null>;
}
