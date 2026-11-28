import { fetchIeltsTestData, isBrowser } from "./ielts-test-data-client";
import { cambridge20Test3TranscriptHtml } from "./listening-transcript-cambridge-20-test-3";

type EngnovateTranscriptMap = Record<string, string>;

let engnovateTranscriptsCache: EngnovateTranscriptMap | null = null;
let engnovateTranscriptsPromise: Promise<EngnovateTranscriptMap> | null = null;

function loadEngnovateTranscripts(): Promise<EngnovateTranscriptMap> {
  if (engnovateTranscriptsCache) {
    return Promise.resolve(engnovateTranscriptsCache);
  }
  if (!engnovateTranscriptsPromise) {
    engnovateTranscriptsPromise = import(
      "./engnovate-listening-generated/transcripts"
    ).then((m) => {
      engnovateTranscriptsCache = m.engnovateTranscripts;
      return engnovateTranscriptsCache;
    });
  }
  return engnovateTranscriptsPromise;
}

function splitLongParagraphs(html: string): string {
    const SENTENCE_BOUNDARY = /(?<=[.!?])\s+(?=[A-Z])/;
    const MIN_CHARS_TO_SPLIT = 200;
    const P_TAG = /<p([^>]*)>([\s\S]*?)<\/p>/g;
    return html.replace(P_TAG, (_, attrs, content) => {
        const textLen = content.replace(/<[^>]+>/g, "").length;
        if (textLen < MIN_CHARS_TO_SPLIT)
            return `<p${attrs}>${content}</p>`;
        const parts = content.split(SENTENCE_BOUNDARY).filter((s: string) => s.trim());
        if (parts.length <= 1)
            return `<p${attrs}>${content}</p>`;
        return parts.map((p: string) => `<p${attrs}>${p.trim()}</p>`).join("");
    });
}

function engnovatePartHtml(
  setId: string,
  testId: string,
  part: number,
  engnovate: EngnovateTranscriptMap,
): string | undefined {
  const key = `${setId}:${testId}`;
  const full =
    setId === "cambridge-20" && testId === "test-3"
      ? cambridge20Test3TranscriptHtml
      : engnovate[key];
    if (!full)
        return undefined;
    const id = `ielts-listening-transcript-${part}`;
    const regex = new RegExp(`<div id="${id}"[\\s\\S]*?(?=<div id="ielts-listening-transcript-|$)`);
    const match = full.match(regex);
    const raw = match ? match[0] : undefined;
    if (!raw)
        return undefined;
    const textOnly = raw.replace(/<[^>]+>/g, "").trim();
    if (textOnly.length < 25)
        return undefined;
    return splitLongParagraphs(raw);
}

/** Sync lookup — only tiny inline data; engnovate loads via {@link getListeningTranscriptHtmlAsync}. */
export function getListeningTranscriptHtml(
  setId: string,
  testId: string,
  part: number,
): string | undefined {
  if (setId === "cambridge-20" && testId === "test-3") {
    return engnovatePartHtml(setId, testId, part, {
      [`${setId}:${testId}`]: cambridge20Test3TranscriptHtml,
    });
  }
  return undefined;
}

export async function getListeningTranscriptHtmlAsync(
  setId: string,
  testId: string,
  part: number,
): Promise<string | undefined> {
  const sync = getListeningTranscriptHtml(setId, testId, part);
  if (sync) return sync;
  if (isBrowser()) {
    // Only this test's transcript — never download every test's transcripts.
    const full = await fetchIeltsTestData<string>("listening-transcript", setId, testId);
    return full
      ? engnovatePartHtml(setId, testId, part, { [`${setId}:${testId}`]: full })
      : undefined;
  }
  const engnovate = await loadEngnovateTranscripts();
  return engnovatePartHtml(setId, testId, part, engnovate);
}
