import type { ThanhLoanListeningBundle } from "@/lib/thanh-loan-listening-generated";
import { stripThanhLoanPromoHtml } from "@/lib/thanh-loan-reading-sanitize";

export type { ThanhLoanListeningBundle };

function testKey(setId: string, testId: string) {
  return `${setId}|${testId}`;
}

let cache: Promise<typeof import("@/lib/thanh-loan-listening-generated")> | null =
  null;

function loadIndex() {
  if (!cache) {
    cache = import("@/lib/thanh-loan-listening-generated");
  }
  return cache;
}

export async function getThanhLoanListeningBundle(
  setId: string,
  testId: string,
): Promise<ThanhLoanListeningBundle | null> {
  const mod = await loadIndex();
  return mod.thanhLoanListeningByTest[testKey(setId, testId)] ?? null;
}

export async function getThanhLoanListeningPartHtml(
  setId: string,
  testId: string,
  part: 1 | 2 | 3 | 4,
): Promise<{ html: string; sourceUrl: string; title: string } | null> {
  const bundle = await getThanhLoanListeningBundle(setId, testId);
  if (!bundle) return null;
  const html = bundle.parts[part];
  if (!html?.trim()) return null;
  return { html: stripThanhLoanPromoHtml(html), sourceUrl: bundle.sourceUrl, title: bundle.title };
}

export async function hasThanhLoanListeningContent(
  setId: string,
  testId: string,
): Promise<boolean> {
  const bundle = await getThanhLoanListeningBundle(setId, testId);
  return Boolean(bundle && Object.keys(bundle.parts).length > 0);
}

