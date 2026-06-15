/**
 * Build data/ielts-hub-covers.json — card id → cover image URL.
 * Listening: DOL tmp/dol-json section coverImage.
 * Writing: engnovate task1 chart image.
 * Reading / speaking passages: Wikipedia thumbnail search by title.
 *
 * Usage: npx tsx scripts/generate-ielts-hub-covers.ts
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { engnovateWritingContent } from "../lib/engnovate-writing-generated/content";
import { getReadingContent } from "../lib/reading-content";
import { normalizeDolUserTestRaw } from "../lib/dol-listening-import/parse-user-test";
import { dolPublicReadingPageUrl } from "../lib/dol-listening-import/public-page-url";
import {
  getIeltsHubCards,
  getIeltsHubPracticeSectionCards,
} from "../lib/ielts-hub-catalog";
import type { IeltsHubSkill } from "../lib/ielts-hub-types";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const DOL_DIR = path.join(ROOT, "tmp/dol-json");
const OUT = path.join(ROOT, "data/ielts-hub-covers.json");

type CoverMap = Record<string, string>;

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function asciiFold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[āàáâãäå]/gi, "a")
    .replace(/[ēèéêë]/gi, "e")
    .replace(/[īìíîï]/gi, "i")
    .replace(/[ōòóôõö]/gi, "o")
    .replace(/[ūùúûü]/gi, "u")
    .replace(/[^\w\s'-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function titleCandidates(title: string): string[] {
  const out = new Set<string>();
  const add = (value: string) => {
    const trimmed = value.trim();
    if (trimmed.length >= 2) out.add(trimmed);
  };

  add(title);
  add(title.replace(/^The\s+/i, ""));
  add(asciiFold(title));
  add(asciiFold(title.replace(/^The\s+/i, "")));

  const stripped = title.replace(/^The\s+/i, "").trim();
  const words = stripped
    .replace(/[^\w\s'-]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (words[0]) add(words[0]!);
  if (words.length >= 2) add(words.slice(0, 2).join(" "));
  if (words.length >= 3) add(words.slice(0, 3).join(" "));
  if (words.length >= 4) add(words.slice(0, 4).join(" "));

  add(stripped.replace(/\s+in\s+.+$/i, "").trim());
  add(stripped.replace(/\s+on\s+.+$/i, "").trim());
  const ofSplit = stripped.split(/\s+of\s+/i)[0]?.trim();
  if (ofSplit) add(ofSplit);

  return [...out];
}

async function wikipediaRestThumb(pageTitle: string): Promise<string | null> {
  if (!pageTitle.trim()) return null;
  const enc = encodeURIComponent(pageTitle.replace(/ /g, "_"));
  try {
    const res = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${enc}`,
      {
        headers: { "User-Agent": "KenWorkspace/1.0 (ielts-hub-covers)" },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { thumbnail?: { source?: string } };
    return json.thumbnail?.source ?? null;
  } catch {
    return null;
  }
}

async function wikipediaOpensearchTitle(query: string): Promise<string | null> {
  if (!query.trim()) return null;
  const params = new URLSearchParams({
    action: "opensearch",
    search: query,
    limit: "1",
    namespace: "0",
    format: "json",
    origin: "*",
  });
  try {
    const res = await fetch(
      `https://en.wikipedia.org/w/api.php?${params}`,
      { signal: AbortSignal.timeout(10_000) },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as [string, string[]];
    return json[1]?.[0] ?? null;
  } catch {
    return null;
  }
}

async function wikipediaSearchThumb(query: string): Promise<string | null> {
  if (!query.trim()) return null;
  const params = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: query,
    gsrnamespace: "0",
    gsrlimit: "3",
    prop: "pageimages",
    piprop: "thumbnail",
    pithumbsize: "640",
    format: "json",
    origin: "*",
  });
  try {
    const res = await fetch(
      `https://en.wikipedia.org/w/api.php?${params}`,
      { signal: AbortSignal.timeout(12_000) },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      query?: {
        pages?: Record<string, { thumbnail?: { source?: string } }>;
      };
    };
    for (const page of Object.values(json.query?.pages ?? {})) {
      const src = page.thumbnail?.source;
      if (src) return src;
    }
  } catch {
    /* skip */
  }
  return null;
}

async function wikipediaThumbForTitle(title: string): Promise<string | null> {
  for (const candidate of titleCandidates(title)) {
    const direct = await wikipediaRestThumb(candidate);
    if (direct) return direct;

    const resolved = await wikipediaOpensearchTitle(candidate);
    if (resolved) {
      const fromResolved = await wikipediaRestThumb(resolved);
      if (fromResolved) return fromResolved;
    }

    const fromSearch = await wikipediaSearchThumb(candidate);
    if (fromSearch) return fromSearch;

    await sleep(60);
  }
  return null;
}

type DolListeningPayload = {
  skill?: string;
  coverImage?: { url?: string };
  test?: { skill?: string; coverImage?: { url?: string } };
  testSections?: Array<{ coverImage?: { url?: string } }>;
};

function loadDolListeningCovers(): CoverMap {
  const out: CoverMap = {};
  if (!fs.existsSync(DOL_DIR)) return out;

  for (const file of fs.readdirSync(DOL_DIR)) {
    const m = file.match(/^cambridge-(\d+)-test-(\d+)\.json$/);
    if (!m) continue;
    const setId = `cambridge-${m[1]}`;
    const testId = `test-${m[2]}`;
    let data: DolListeningPayload;
    try {
      data = JSON.parse(fs.readFileSync(path.join(DOL_DIR, file), "utf8"));
    } catch {
      continue;
    }

    const skill = data.test?.skill ?? data.skill;
    if (skill !== "LISTENING") continue;

    const fullId = `listening-full|${setId}|${testId}`;
    const testCover = data.test?.coverImage?.url ?? data.coverImage?.url;
    if (testCover) out[fullId] = testCover;

    const sections = data.testSections ?? [];
    sections.forEach((sec, idx) => {
      const part = idx + 1;
      const url = sec.coverImage?.url;
      if (!url) return;
      out[`listening-passage|${setId}|${testId}|p${part}`] = url;
    });
  }
  return out;
}

function loadWritingCovers(): CoverMap {
  const out: CoverMap = {};
  for (const [key, content] of Object.entries(engnovateWritingContent)) {
    const url = content.task1?.imageUrl;
    if (!url) continue;
    const [setId, testId] = key.split("|");
    if (!setId || !testId) continue;
    out[`writing-full|${setId}|${testId}`] = url;
  }
  return out;
}

type DolSkillPayload = DolListeningPayload;

function dolPayloadToReadingCovers(
  setId: string,
  testId: string,
  data: DolSkillPayload,
): CoverMap {
  const out: CoverMap = {};
  const skill = data.test?.skill ?? data.skill;
  if (skill !== "READING") return out;

  const fullId = `reading-full|${setId}|${testId}`;
  const testCover = data.test?.coverImage?.url ?? data.coverImage?.url;
  if (testCover) out[fullId] = testCover;

  const sections = data.testSections ?? [];
  sections.forEach((sec, idx) => {
    const part = idx + 1;
    const url = sec.coverImage?.url;
    if (!url) return;
    out[`reading-passage|${setId}|${testId}|p${part}`] = url;
  });
  return out;
}

async function fetchDolReadingPayload(
  setId: string,
  testId: string,
): Promise<DolSkillPayload | null> {
  const url = dolPublicReadingPageUrl(setId, testId);
  if (!url) return null;

  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "KenWorkspace/1.0 (ielts-hub-covers)" },
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const m = html.match(
      /<script id="__NEXT_DATA__" type="application\/json">([\s\S]+?)<\/script>/,
    );
    if (!m) return null;
    const outer = JSON.parse(m[1]!) as {
      props?: { pageProps?: { encryptedData?: string } };
    };
    const enc = outer.props?.pageProps?.encryptedData;
    if (!enc) return null;
    const inner = JSON.parse(decodeURIComponent(enc)) as unknown;
    return normalizeDolUserTestRaw(inner) as DolSkillPayload;
  } catch {
    return null;
  }
}

async function loadDolReadingCovers(): Promise<CoverMap> {
  const out: CoverMap = {};
  const jobs: Array<{ setId: string; testId: string }> = [];

  for (let book = 10; book <= 20; book += 1) {
    const setId = `cambridge-${book}`;
    for (let t = 1; t <= 4; t += 1) {
      jobs.push({ setId, testId: `test-${t}` });
    }
  }

  console.log(`DOL reading pages: ${jobs.length} tests…`);
  for (let i = 0; i < jobs.length; i += 1) {
    const { setId, testId } = jobs[i]!;
    const payload = await fetchDolReadingPayload(setId, testId);
    if (payload) {
      Object.assign(out, dolPayloadToReadingCovers(setId, testId, payload));
    } else {
      console.warn(`  skip ${setId}|${testId}`);
    }
    if ((i + 1) % 10 === 0) {
      console.log(`  ${i + 1}/${jobs.length}`);
    }
    await sleep(200);
  }
  return out;
}

function sectionWikiQuery(card: {
  id: string;
  skill: IeltsHubSkill;
  title: string;
  questionTypes: string[];
  questionStart?: number;
  part?: number;
}): string {
  if (card.skill === "reading") {
    const m = card.id.match(
      /^reading-section\|(cambridge-\d+)\|(test-\d+)\|p(\d+)/,
    );
    if (m) {
      const [, setId, testId, partStr] = m;
      const part = Number(partStr);
      const passageTitle = getReadingContent(setId!, testId!)?.passages?.[part - 1]
        ?.title;
      const typeLabel = card.questionTypes[0] ?? "";
      if (passageTitle) {
        return `${passageTitle} ${typeLabel} ${card.questionStart ?? ""}`.trim();
      }
    }
  }
  if (card.skill === "listening") {
    const typeLabel = card.questionTypes[0] ?? "";
    return `${typeLabel} ${card.title}`.trim();
  }
  return `${card.questionTypes[0] ?? ""} ${card.title}`.trim();
}

async function loadPracticeSectionCovers(existing: CoverMap): Promise<CoverMap> {
  const out: CoverMap = {};
  const thumbCache = new Map<string, string | null>();
  const skills: IeltsHubSkill[] = [
    "reading",
    "listening",
    "writing",
    "speaking",
  ];

  const cards = skills.flatMap((skill) =>
    getIeltsHubPracticeSectionCards(skill),
  );
  console.log(`Section cover lookups: ${cards.length} cards…`);

  for (let i = 0; i < cards.length; i++) {
    const card = cards[i]!;
    if (existing[card.id] || out[card.id]) continue;

    const query = sectionWikiQuery(card);
    let thumb = thumbCache.get(query);
    if (thumb === undefined) {
      thumb = await wikipediaThumbForTitle(query);
      thumbCache.set(query, thumb);
      await sleep(120);
    }
    if (thumb) {
      out[card.id] = thumb;
    }

    if ((i + 1) % 25 === 0) {
      console.log(`  sections ${i + 1}/${cards.length}`);
    }
  }
  return out;
}

async function main(): Promise<void> {
  const sectionsOnly = process.argv.includes("--sections-only");
  const existing: CoverMap = sectionsOnly && fs.existsSync(OUT)
    ? (JSON.parse(fs.readFileSync(OUT, "utf8")) as CoverMap)
    : {};

  const covers: CoverMap = sectionsOnly
    ? { ...existing }
    : {
        ...loadDolListeningCovers(),
        ...(await loadDolReadingCovers()),
        ...loadWritingCovers(),
      };

  if (!sectionsOnly) {
    const thumbCache = new Map<string, string | null>();
    const skills: IeltsHubSkill[] = [
      "reading",
      "listening",
      "writing",
      "speaking",
    ];

    const needWiki: Array<{ id: string; title: string }> = [];
    for (const skill of skills) {
      if (
        skill === "listening" ||
        skill === "writing" ||
        skill === "reading" ||
        skill === "speaking"
      ) {
        continue;
      }
      for (const card of getIeltsHubCards(skill)) {
        if (covers[card.id]) continue;
        needWiki.push({ id: card.id, title: card.title });
      }
    }

    const uniqueTitles = [...new Set(needWiki.map((n) => n.title))];
    console.log(`Wikipedia lookups: ${uniqueTitles.length} unique titles…`);

    for (let i = 0; i < uniqueTitles.length; i++) {
      const title = uniqueTitles[i]!;
      const thumb = await wikipediaThumbForTitle(title);
      thumbCache.set(title, thumb);
      if ((i + 1) % 10 === 0) {
        console.log(`  ${i + 1}/${uniqueTitles.length}`);
      }
      await sleep(150);
    }

    for (const { id, title } of needWiki) {
      const url = thumbCache.get(title);
      if (url) covers[id] = url;
    }

    // Full reading tests: first passage cover
    for (const card of getIeltsHubCards("reading")) {
      if (card.kind !== "full" || covers[card.id]) continue;
      const part1 = getIeltsHubCards("reading").find(
        (c) =>
          c.kind === "passage" &&
          c.cambridgeNumber === card.cambridgeNumber &&
          c.testLabel === card.testLabel &&
          c.part === 1,
      );
      if (part1 && covers[part1.id]) {
        covers[card.id] = covers[part1.id];
      }
    }

    // Speaking: always reuse reading (or listening) test cover — never Wikipedia
    for (const card of getIeltsHubCards("speaking")) {
      const setId = card.id.split("|")[1];
      const testId = card.id.split("|")[2];
      if (!setId || !testId) continue;
      const readingFull = covers[`reading-full|${setId}|${testId}`];
      const listeningFull = covers[`listening-full|${setId}|${testId}`];
      if (readingFull) covers[card.id] = readingFull;
      else if (listeningFull) covers[card.id] = listeningFull;
    }
  }

  Object.assign(covers, await loadPracticeSectionCovers(covers));

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, `${JSON.stringify(covers, null, 2)}\n`);
  console.log(`Wrote ${Object.keys(covers).length} covers → ${OUT}`);
}

void main();
