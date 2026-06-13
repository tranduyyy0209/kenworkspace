/**
 * Download Dol public listening SSR JSON (explanations; usually no timestamps).
 * Does not replace existing tmp/dol-json files (keeps user-test Response copies).
 *
 *   npx tsx scripts/fetch-dol-public-listening.ts --from=10 --to=20
 */
import fs from "node:fs";
import path from "node:path";
import { normalizeDolUserTestRaw } from "../lib/dol-listening-import/parse-user-test";
import { dolPublicListeningPageUrl } from "../lib/dol-listening-import/public-page-url";
import { kenKeyToDolTestId } from "../lib/dol-listening-import/test-key";

function parseArgs(argv: string[]) {
  const getNum = (prefix: string) => {
    const arg = argv.find((a) => a.startsWith(prefix));
    return arg ? Number(arg.slice(prefix.length)) : undefined;
  };
  return {
    from: getNum("--from=") ?? 10,
    to: getNum("--to=") ?? 20,
    outDir: path.join(
      process.cwd(),
      argv.find((a) => a.startsWith("--out-dir="))?.slice("--out-dir=".length) ??
        "tmp/dol-json",
    ),
    force: argv.includes("--force"),
  };
}

function extractPayload(html: string): unknown {
  const m = html.match(
    /<script id="__NEXT_DATA__" type="application\/json">([\s\S]+?)<\/script>/,
  );
  if (!m) throw new Error("No __NEXT_DATA__");
  const outer = JSON.parse(m[1]!) as {
    props?: { pageProps?: { encryptedData?: string } };
  };
  const enc = outer.props?.pageProps?.encryptedData;
  if (!enc) throw new Error("No encryptedData");
  const inner = JSON.parse(decodeURIComponent(enc)) as unknown;
  return normalizeDolUserTestRaw(inner);
}

async function fetchHtml(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; KenWorkspace/1.0)" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  fs.mkdirSync(opts.outDir, { recursive: true });

  let ok = 0;
  let skip = 0;
  let fail = 0;

  for (let book = opts.from; book <= opts.to; book += 1) {
    for (let t = 1; t <= 4; t += 1) {
      const setId = `cambridge-${book}`;
      const testId = `test-${t}`;
      const outPath = path.join(opts.outDir, `${setId}-${testId}.json`);

      if (fs.existsSync(outPath) && !opts.force) {
        skip += 1;
        console.log(`${setId}|${testId} — SKIP (file exists, use --force to overwrite)`);
        continue;
      }

      const url = dolPublicListeningPageUrl(setId, testId);
      if (!url) {
        fail += 1;
        console.error(`${setId}|${testId} — FAIL (no public URL)`);
        continue;
      }

      try {
        const html = await fetchHtml(url);
        const payload = extractPayload(html) as Record<string, unknown>;
        const dolTestId = kenKeyToDolTestId(setId, testId);
        if (dolTestId) {
          payload.test = {
            ...(typeof payload.test === "object" && payload.test ? payload.test : {}),
            testID: dolTestId,
          };
        }
        fs.writeFileSync(outPath, JSON.stringify(payload), "utf8");
        ok += 1;
        const kb = Math.round(fs.statSync(outPath).size / 1024);
        console.log(`${setId}|${testId} — OK (${kb} KB) ← public SSR`);
      } catch (err) {
        fail += 1;
        console.error(
          `${setId}|${testId} — FAIL ${err instanceof Error ? err.message : err}`,
        );
      }
    }
  }

  console.log(`\nDone: ok=${ok}, skip=${skip}, fail=${fail} → ${opts.outDir}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
