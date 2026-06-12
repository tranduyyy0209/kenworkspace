/**
 * Scrape engnovate reading test page → TypeScript question field mapping.
 * Usage: npx tsx scripts/scrape-reading-engnovate-meta.ts cambridge-20 test-4
 */
import {
  parseReadingEngnovateMetaFromHtml,
  readingEngnovatePageUrl,
} from "../lib/reading-engnovate-scrape";

const slug = process.argv.slice(2);
if (slug.length < 2) {
  console.error("Usage: npx tsx scripts/scrape-reading-engnovate-meta.ts <setId> <testId>");
  process.exit(1);
}

const [setId, testId] = slug;
const url = readingEngnovatePageUrl(setId, testId);

const res = await fetch(url, {
  signal: AbortSignal.timeout(20_000),
  headers: {
    "User-Agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  },
});
if (!res.ok) {
  console.error(`HTTP ${res.status} for ${url}`);
  process.exit(1);
}

const html = await res.text();
const meta = parseReadingEngnovateMetaFromHtml(html);
if (!meta) {
  console.error("Could not parse post_id or question fields.");
  process.exit(1);
}

console.log(`// ${setId}|${testId} from ${url}`);
console.log(`"${setId}|${testId}": {`);
console.log(`  postId: "${meta.postId}",`);
if (meta.nonce) console.log(`  nonce: "${meta.nonce}",`);
console.log("  questions: [");
for (const p of meta.questions) {
  console.log(
    `    { questionNumber: ${p.questionNumber}, sectionId: "${p.sectionId}", questionNumberInSection: ${p.questionNumberInSection}, fieldName: "${p.fieldName}" },`,
  );
}
console.log("  ],");
console.log("},");
