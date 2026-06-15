/** Public Dol SSR pages (no login) — explanations, usually no per-question timestamps. */
export function dolPublicListeningPageUrl(setId: string, testId: string): string | null {
  const book = /^cambridge-(\d+)$/.exec(setId)?.[1];
  const testNum = /^test-(\d+)$/.exec(testId)?.[1];
  if (!book || !testNum) return null;

  const n = Number(book);
  if (n === 20) {
    return `https://tuhoc.dolenglish.vn/luyen-thi-ielts/cambridge-ielts-${book}-test-${testNum}-listening`;
  }
  if (n >= 10 && n <= 19) {
    return `https://tuhoc.dolenglish.vn/luyen-thi-ielts/ielts-online-test-cambridge-ielts-${book}-test-${testNum}-listening-questions-answer-key-audio-transcript-dap-an-giai-thich-chi-tiet-free-pdf-download`;
  }
  return null;
}

export function dolPublicReadingPageUrl(setId: string, testId: string): string | null {
  const book = /^cambridge-(\d+)$/.exec(setId)?.[1];
  const testNum = /^test-(\d+)$/.exec(testId)?.[1];
  if (!book || !testNum) return null;

  const n = Number(book);
  if (n === 20) {
    return `https://tuhoc.dolenglish.vn/luyen-thi-ielts/cambridge-ielts-${book}-test-${testNum}-reading`;
  }
  if (n >= 10 && n <= 19) {
    return `https://tuhoc.dolenglish.vn/luyen-thi-ielts/ielts-online-test-cambridge-ielts-${book}-test-${testNum}-reading-questions-answer-key-de-bai-dap-an-giai-thich-chi-tiet-free-pdf-download`;
  }
  return null;
}
