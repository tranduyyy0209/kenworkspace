// Pure key helpers (no test data imports) so exam pages can use them without
// pulling the practice catalogs — and every test's content — into the bundle.

export function readingPracticeSectionKey(section: {
  setId: string;
  testId: string;
  part: number;
  questionStart: number;
  questionEnd: number;
}): string {
  return `${section.setId}|${section.testId}|p${section.part}|q${section.questionStart}-${section.questionEnd}`;
}

export function listeningPracticeSectionKey(section: {
  setId: string;
  testId: string;
  part: number;
  questionStart: number;
  questionEnd: number;
  blockKey: string;
}): string {
  return `${section.setId}|${section.testId}|p${section.part}|q${section.questionStart}-${section.questionEnd}|${section.blockKey}`;
}
