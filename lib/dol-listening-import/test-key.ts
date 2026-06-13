/** Map Dol `testID` (e.g. CAM20_L1) → Ken keys. */
export function dolTestIdToKenKey(dolTestId: string): string | null {
  const m = /^CAM(\d+)_L(\d+)$/i.exec(dolTestId.trim());
  if (!m) return null;
  return `cambridge-${m[1]}|test-${m[2]}`;
}

export function kenKeyToDolTestId(setId: string, testId: string): string | null {
  const m = /^cambridge-(\d+)$/.exec(setId);
  const t = /^test-(\d+)$/.exec(testId);
  if (!m || !t) return null;
  return `CAM${m[1]}_L${t[1]}`;
}

export function dolPracticePagePath(setId: string, testId: string): string {
  const book = setId.replace(/^cambridge-/, "");
  const testNum = testId.replace(/^test-/, "");
  return `/luyen-thi-ielts/luyen-tap-cambridge-ielts-${book}-listening-test-${testNum}`;
}

export function dolBookCatalogPath(setId: string): string {
  const book = setId.replace(/^cambridge-/, "");
  return `/luyen-thi-ielts/cambridge-ielts-${book}-full-test`;
}
