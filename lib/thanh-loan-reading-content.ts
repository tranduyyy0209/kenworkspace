import type { ThanhLoanReadingBundle } from "@/lib/thanh-loan-reading-generated";
import { stripThanhLoanPromoHtml } from "@/lib/thanh-loan-reading-sanitize";

export type { ThanhLoanReadingBundle };

function testKey(setId: string, testId: string) {
  return `${setId}|${testId}`;
}

let cache: Promise<typeof import("@/lib/thanh-loan-reading-generated")> | null =
  null;

function loadIndex() {
  if (!cache) {
    cache = import("@/lib/thanh-loan-reading-generated");
  }
  return cache;
}

export async function getThanhLoanReadingBundle(
  setId: string,
  testId: string,
): Promise<ThanhLoanReadingBundle | null> {
  const mod = await loadIndex();
  return mod.thanhLoanReadingByTest[testKey(setId, testId)] ?? null;
}

export async function getThanhLoanReadingPartHtml(
  setId: string,
  testId: string,
  part: 1 | 2 | 3,
): Promise<{ html: string; sourceUrl: string; title: string } | null> {
  const bundle = await getThanhLoanReadingBundle(setId, testId);
  if (!bundle) return null;
  const html = bundle.parts[part];
  if (!html?.trim()) return null;
  return {
    html: stripThanhLoanPromoHtml(html),
    sourceUrl: bundle.sourceUrl,
    title: bundle.title,
  };
}

export async function hasThanhLoanReadingContent(
  setId: string,
  testId: string,
): Promise<boolean> {
  const bundle = await getThanhLoanReadingBundle(setId, testId);
  return Boolean(bundle && Object.keys(bundle.parts).length > 0);
}
