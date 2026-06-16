import { engnovateListeningContentKeys } from "../lib/engnovate-listening-generated/keys";
import { getListeningTranscriptHtmlAsync } from "../lib/listening-transcripts";

async function main() {
  const keys = [...engnovateListeningContentKeys].sort();
  const missing: string[] = [];

  for (const k of keys) {
    const [setId, testId] = k.split("|");
    for (let part = 1; part <= 4; part++) {
      const html = await getListeningTranscriptHtmlAsync(setId, testId, part);
      if (!html) missing.push(`${k}|p${part}`);
    }
  }

  console.log(
    `Listening transcript coverage: ${keys.length * 4 - missing.length}/${keys.length * 4} parts`,
  );
  if (missing.length) {
    console.log("Missing:");
    for (const row of missing) console.log(`  ${row}`);
    process.exit(1);
  }
}

void main();
