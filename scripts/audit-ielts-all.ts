/**
 * Comprehensive IELTS content audit — Reading, Listening, Writing, Speaking (Cam 10–20).
 * Run: npx tsx scripts/audit-ielts-all.ts
 */
import { getReadingContent, hasTestContent as hasReadingContent } from "../lib/reading-content";
import { getPartContent, hasTestContent as hasListeningContent } from "../lib/listening-part-content";
import { resolveReadingCorrectAnswers } from "../lib/reading-correct-answers";
import { resolveListeningCorrectAnswers } from "../lib/listening-answer-store";
import { getWritingContent, hasWritingContent } from "../lib/writing-content";
import { getSpeakingCamContent, hasSpeakingCamContent } from "../lib/speaking-cam-content";
import { getWritingHubTestMeta } from "../lib/writing-hub-metadata";
import { listeningSets } from "../lib/listening-data";

const CAM_MIN = 10;
const CAM_MAX = 20;

const tests: string[] = [];
for (let b = CAM_MIN; b <= CAM_MAX; b++) {
  for (let t = 1; t <= 4; t++) {
    tests.push(`cambridge-${b}|test-${t}`);
  }
}

function collectQnums(obj: unknown, max = 40): number[] {
  const nums: number[] = [];
  const walk = (o: unknown) => {
    if (!o || typeof o !== "object") return;
    if (Array.isArray(o)) {
      o.forEach(walk);
      return;
    }
    const r = o as Record<string, unknown>;
    if (typeof r.qNum === "number" && r.qNum >= 1 && r.qNum <= max) nums.push(r.qNum);
    if (typeof r.blank === "number" && r.blank >= 1 && r.blank <= max) nums.push(r.blank);
    if (r.type === "blank" && typeof r.qNum === "number" && r.qNum >= 1 && r.qNum <= max)
      nums.push(r.qNum);
    if (Array.isArray(r.qNums)) {
      for (const n of r.qNums) {
        if (typeof n === "number" && n >= 1 && n <= max) nums.push(n);
      }
    }
    Object.values(r).forEach(walk);
  };
  walk(obj);
  return [...new Set(nums)].sort((a, b) => a - b);
}

function missingRange(nums: number[], lo: number, hi: number): number[] {
  const miss: number[] = [];
  for (let n = lo; n <= hi; n++) {
    if (!nums.includes(n)) miss.push(n);
  }
  return miss;
}

function countResolvedAnswers(
  resolved: Record<number, unknown> | undefined,
): { have: number; missing: number[] } {
  if (!resolved) return { have: 0, missing: [...Array(40)].map((_, i) => i + 1) };
  const missing: number[] = [];
  for (let q = 1; q <= 40; q++) {
    const a = resolved[q];
    if (a === undefined || a === "" || (Array.isArray(a) && a.length === 0)) {
      missing.push(q);
    }
  }
  return { have: 40 - missing.length, missing };
}

type Severity = "critical" | "major" | "minor";
type Issue = { severity: Severity; message: string };

type TestReport = {
  key: string;
  skill: string;
  issues: Issue[];
};

function push(
  bucket: TestReport[],
  key: string,
  skill: string,
  severity: Severity,
  message: string,
) {
  let entry = bucket.find((e) => e.key === key && e.skill === skill);
  if (!entry) {
    entry = { key, skill, issues: [] };
    bucket.push(entry);
  }
  entry.issues.push({ severity, message });
}

const reports: TestReport[] = [];

// ── Reading ──────────────────────────────────────────────────────────────
for (const key of tests) {
  const [setId, testId] = key.split("|");
  if (!hasReadingContent(setId, testId)) {
    push(reports, key, "reading", "critical", "Không có reading content");
    continue;
  }
  const reading = getReadingContent(setId, testId);
  if (!reading) continue;

  const rNums = collectQnums(reading.parts);
  const rMissing = missingRange(rNums, 1, 40);
  if (rMissing.length === 40) {
    push(reports, key, "reading", "critical", "Không có câu hỏi nào trên UI (0/40)");
  } else if (rMissing.length > 8) {
    push(
      reports,
      key,
      "reading",
      "critical",
      `Thiếu ${rMissing.length}/40 câu UI: ${rMissing.join(",")}`,
    );
  } else if (rMissing.length > 0) {
    push(
      reports,
      key,
      "reading",
      "minor",
      `Thiếu ${rMissing.length} câu UI: ${rMissing.join(",")}`,
    );
  }

  const bogus = rNums.filter((n) => n > 40);
  if (bogus.length) {
    push(reports, key, "reading", "major", `Số câu >40: ${bogus.join(",")}`);
  }

  let notesMash = 0;
  let tfngPlaceholder = 0;
  let emptySummary = 0;
  for (const part of [1, 2, 3] as const) {
    for (const b of reading.parts[part].blocks) {
      if (
        b.type === "trueFalseNg" &&
        /complete the (?:notes|table) below/i.test(b.instruction)
      ) {
        notesMash++;
      }
      if (
        b.type === "trueFalseNg" &&
        b.questions?.every((q) => q.text.trim().toUpperCase() === "NOT GIVEN")
      ) {
        tfngPlaceholder += b.questions.length;
      }
      if (b.type === "summary" || b.type === "summaryFromList") {
        const items = b.items ?? [];
        emptySummary += items.filter((i) => !i.prefix.trim()).length;
      }
    }
  }
  if (notesMash) {
    push(
      reports,
      key,
      "reading",
      "major",
      `${notesMash} block TFNG lẫn "Complete the notes" (parser không tách được)`,
    );
  }
  if (tfngPlaceholder) {
    push(
      reports,
      key,
      "reading",
      "major",
      `${tfngPlaceholder} câu TFNG/YN chỉ hiển thị "NOT GIVEN" (placeholder)`,
    );
  }
  if (emptySummary) {
    push(
      reports,
      key,
      "reading",
      "minor",
      `${emptySummary} dòng summary prefix rỗng`,
    );
  }

  const answers = resolveReadingCorrectAnswers(setId, testId);
  const ans = countResolvedAnswers(answers);
  if (ans.have === 0) {
    push(reports, key, "reading", "critical", "Không có đáp án (0/40)");
  } else if (ans.missing.length > 5) {
    push(
      reports,
      key,
      "reading",
      "major",
      `Thiếu ${ans.missing.length} đáp án: ${ans.missing.join(",")}`,
    );
  } else if (ans.missing.length > 0) {
    push(
      reports,
      key,
      "reading",
      "minor",
      `Thiếu ${ans.missing.length} đáp án: ${ans.missing.join(",")}`,
    );
  }

  const uiWithoutAnswer = rNums.filter((q) => ans.missing.includes(q));
  if (uiWithoutAnswer.length > 0 && ans.have > 0) {
    push(
      reports,
      key,
      "reading",
      "major",
      `Có UI nhưng không có đáp án: Q${uiWithoutAnswer.join(",Q")}`,
    );
  }
}

// ── Listening ────────────────────────────────────────────────────────────
const localAnswersByKey = new Map<string, Record<number, string | string[]>>();
for (const set of listeningSets) {
  for (const test of set.tests) {
    if (test.correctAnswers) {
      localAnswersByKey.set(`${set.id}|${test.id}`, test.correctAnswers);
    }
  }
}

for (const key of tests) {
  const [setId, testId] = key.split("|");
  if (!hasListeningContent(setId, testId)) {
    push(reports, key, "listening", "critical", "Không có listening content");
    continue;
  }
  const pc = getPartContent(setId, testId);
  const ranges = {
    part1: [1, 10],
    part2: [11, 20],
    part3: [21, 30],
    part4: [31, 40],
  } as const;
  const lNums = {
    part1: collectQnums(pc.part1, 10).filter((n) => n <= 10),
    part2: collectQnums(pc.part2, 20).filter((n) => n >= 11 && n <= 20),
    part3: collectQnums(pc.part3, 30).filter((n) => n >= 21 && n <= 30),
    part4: collectQnums(pc.part4, 40).filter((n) => n >= 31 && n <= 40),
  };
  const allL = [...lNums.part1, ...lNums.part2, ...lNums.part3, ...lNums.part4];

  if (allL.length === 0) {
    push(reports, key, "listening", "critical", "Không có câu hỏi nào trên UI (0/40)");
  } else if (allL.length < 32) {
    push(reports, key, "listening", "critical", `Chỉ ${allL.length}/40 câu có ô trả lời trên UI`);
  } else if (allL.length < 40) {
    push(reports, key, "listening", "major", `Chỉ ${allL.length}/40 câu có ô trả lời trên UI`);
  }

  for (const [part, [lo, hi]] of Object.entries(ranges)) {
    const miss = missingRange(lNums[part as keyof typeof lNums], lo, hi);
    if (miss.length > 3) {
      push(
        reports,
        key,
        "listening",
        "major",
        `${part}: thiếu UI câu ${miss.join(",")}`,
      );
    } else if (miss.length > 0) {
      push(
        reports,
        key,
        "listening",
        "minor",
        `${part}: thiếu UI câu ${miss.join(",")}`,
      );
    }
  }

  const answers = resolveListeningCorrectAnswers(
    setId,
    testId,
    localAnswersByKey.get(key),
  );
  const ans = countResolvedAnswers(answers);
  if (ans.have === 0) {
    push(reports, key, "listening", "critical", "Không có đáp án (0/40)");
  } else if (ans.missing.length > 5) {
    push(
      reports,
      key,
      "listening",
      "major",
      `Thiếu ${ans.missing.length} đáp án: ${ans.missing.join(",")}`,
    );
  } else if (ans.missing.length > 0) {
    push(
      reports,
      key,
      "listening",
      "minor",
      `Thiếu ${ans.missing.length} đáp án: ${ans.missing.join(",")}`,
    );
  }

  const uiWithoutAnswer = allL.filter((q) => ans.missing.includes(q));
  if (uiWithoutAnswer.length > 0 && ans.have > 0) {
    push(
      reports,
      key,
      "listening",
      "major",
      `Có UI nhưng không có đáp án: Q${uiWithoutAnswer.join(",Q")}`,
    );
  }
}

// ── Writing ──────────────────────────────────────────────────────────────
const IMAGE_TASK1_TYPES = new Set(["line", "bar", "pie", "table", "map", "process", "mixed"]);

for (const key of tests) {
  const [setId, testId] = key.split("|");
  if (!hasWritingContent(setId, testId)) {
    push(reports, key, "writing", "critical", "Không có writing content");
    continue;
  }
  const content = getWritingContent(setId, testId);
  if (!content) continue;

  if (!content.task1.prompt?.trim()) {
    push(reports, key, "writing", "critical", "Task 1 prompt rỗng");
  } else if (content.task1.prompt.trim().length < 30) {
    push(reports, key, "writing", "minor", "Task 1 prompt quá ngắn");
  }

  if (!content.task2.prompt?.trim()) {
    push(reports, key, "writing", "critical", "Task 2 prompt rỗng");
  } else if (content.task2.prompt.trim().length < 30) {
    push(reports, key, "writing", "minor", "Task 2 prompt quá ngắn");
  }

  const meta = getWritingHubTestMeta(setId, testId);
  if (meta && IMAGE_TASK1_TYPES.has(meta.task1Type) && !content.task1.imageUrl?.trim()) {
    push(
      reports,
      key,
      "writing",
      "major",
      `Task 1 loại ${meta.task1TypeLabel} nhưng thiếu imageUrl`,
    );
  }

  if (content.task1.imageUrl?.trim()) {
    try {
      const url = new URL(content.task1.imageUrl);
      if (!["http:", "https:"].includes(url.protocol)) {
        push(reports, key, "writing", "major", `imageUrl protocol lạ: ${url.protocol}`);
      }
    } catch {
      push(reports, key, "writing", "major", `imageUrl không hợp lệ: ${content.task1.imageUrl.slice(0, 60)}`);
    }
  }
}

// ── Speaking ─────────────────────────────────────────────────────────────
for (const key of tests) {
  const [setId, testId] = key.split("|");
  if (!hasSpeakingCamContent(setId, testId)) {
    push(reports, key, "speaking", "critical", "Không có speaking content");
    continue;
  }
  const content = getSpeakingCamContent(setId, testId);
  if (!content) continue;

  if (content.part1.length === 0) {
    push(reports, key, "speaking", "critical", "Part 1 không có câu hỏi");
  } else if (content.part1.length < 3) {
    push(reports, key, "speaking", "major", `Part 1 chỉ ${content.part1.length} câu (bất thường)`);
  }

  if (content.part2.length === 0) {
    push(reports, key, "speaking", "critical", "Part 2 (cue card) rỗng");
  } else if (content.part2.length > 1) {
    push(reports, key, "speaking", "minor", `Part 2 có ${content.part2.length} cue card (thường là 1)`);
  }

  if (content.part3.length === 0) {
    push(reports, key, "speaking", "critical", "Part 3 không có câu hỏi");
  } else if (content.part3.length < 3) {
    push(reports, key, "speaking", "major", `Part 3 chỉ ${content.part3.length} câu`);
  }

  for (const [partName, questions] of [
    ["part1", content.part1],
    ["part2", content.part2],
    ["part3", content.part3],
  ] as const) {
    const empty = questions.filter((q) => !q.text?.trim());
    if (empty.length) {
      push(
        reports,
        key,
        "speaking",
        "major",
        `${partName}: ${empty.length} câu text rỗng (#${empty.map((q) => q.number).join(",#")})`,
      );
    }
    const nums = questions.map((q) => q.number).sort((a, b) => a - b);
    const dupes = nums.filter((n, i) => nums.indexOf(n) !== i);
    if (dupes.length) {
      push(reports, key, "speaking", "major", `${partName}: số câu trùng ${[...new Set(dupes)].join(",")}`);
    }
  }
}

// ── Summary ──────────────────────────────────────────────────────────────
function summarize(skill: string) {
  const skillReports = reports.filter((r) => r.skill === skill);
  const counts = { critical: 0, major: 0, minor: 0, tests: 0 };
  for (const r of skillReports) {
    counts.tests++;
    for (const i of r.issues) counts[i.severity]++;
  }
  return counts;
}

const bySkill = {
  reading: summarize("reading"),
  listening: summarize("listening"),
  writing: summarize("writing"),
  speaking: summarize("speaking"),
};

const criticalOnly = reports
  .map((r) => ({
    ...r,
    issues: r.issues.filter((i) => i.severity === "critical"),
  }))
  .filter((r) => r.issues.length > 0);

const majorOnly = reports
  .map((r) => ({
    ...r,
    issues: r.issues.filter((i) => i.severity === "major"),
  }))
  .filter((r) => r.issues.length > 0);

const minorOnly = reports
  .map((r) => ({
    ...r,
    issues: r.issues.filter((i) => i.severity === "minor"),
  }))
  .filter((r) => r.issues.length > 0);

console.log(
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      scope: `Cambridge ${CAM_MIN}–${CAM_MAX}, ${tests.length} tests × 4 skills`,
      summary: bySkill,
      totals: {
        testsWithAnyIssue: reports.length,
        criticalIssues: Object.values(bySkill).reduce((s, v) => s + v.critical, 0),
        majorIssues: Object.values(bySkill).reduce((s, v) => s + v.major, 0),
        minorIssues: Object.values(bySkill).reduce((s, v) => s + v.minor, 0),
      },
      critical: criticalOnly,
      major: majorOnly,
      minor: minorOnly,
    },
    null,
    2,
  ),
);
