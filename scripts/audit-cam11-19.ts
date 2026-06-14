import { getReadingContent } from "../lib/reading-content";
import { getPartContent } from "../lib/listening-part-content";

const tests: string[] = [];
for (let b = 11; b <= 19; b++) {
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
        if (typeof r.qNum === "number" && r.qNum >= 1 && r.qNum <= max)
            nums.push(r.qNum);
        if (typeof r.blank === "number" && r.blank >= 1 && r.blank <= max)
            nums.push(r.blank);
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

function mashedContent(content: { text?: string }[] | undefined): boolean {
    if (!content?.length) return false;
    const texts = content.filter((x) => "text" in x && x.text) as {
        text: string;
    }[];
    if (
        texts.some(
            (x) =>
                x.text.length > 160 &&
                (x.text.match(/\n/g) ?? []).length < 2,
        )
    )
        return true;
    if (
        texts.some(
            (x) =>
                /Complete the (?:notes|form) below/i.test(x.text) &&
                x.text.length > 100,
        ) &&
        content.length <= 4
    )
        return true;
    return false;
}

type Entry = { key: string; issues: string[] };

const readingCritical: Entry[] = [];
const readingMinor: Entry[] = [];
const listeningRender: Entry[] = [];
const listeningData: Entry[] = [];

for (const key of tests) {
    const [setId, testId] = key.split("|");
    const reading = getReadingContent(setId, testId);
    if (!reading) {
        readingCritical.push({ key, issues: ["Không có reading content"] });
        continue;
    }

    const rIssues: string[] = [];
    const rNums = collectQnums(reading.parts);
    const rMissing: number[] = [];
    for (let q = 1; q <= 40; q++) {
        if (!rNums.includes(q)) rMissing.push(q);
    }
    if (rMissing.length) {
        rIssues.push(`Thiếu ${rMissing.length} câu (1–40): ${rMissing.join(",")}`);
    }
    const bogus = rNums.filter((n) => n > 40);
    if (bogus.length) {
        rIssues.push(`Số câu gộp sai: ${bogus.join(",")}`);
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
                b.questions?.every(
                    (q) => q.text.trim().toUpperCase() === "NOT GIVEN",
                )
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
        rIssues.push(
            `${notesMash} block TFNG chứa "Complete the notes" (không tách được sau khi tắt parser)`,
        );
    }
    if (tfngPlaceholder) {
        rIssues.push(
            `${tfngPlaceholder} câu TFNG/YN chỉ hiển thị text "NOT GIVEN" (placeholder)`,
        );
    }
    if (emptySummary) {
        rIssues.push(
            `${emptySummary} dòng summary có prefix rỗng → mỗi blank một đoạn riêng (linear mode)`,
        );
    }

    if (
        rMissing.length > 8 ||
        notesMash > 0 ||
        tfngPlaceholder > 0 ||
        bogus.length > 0
    ) {
        readingCritical.push({ key, issues: rIssues });
    } else if (rIssues.length) {
        readingMinor.push({ key, issues: rIssues });
    }

    const pc = getPartContent(setId, testId);
    const lNums = {
        part1: collectQnums(pc.part1, 10).filter((n) => n <= 10),
        part2: collectQnums(pc.part2, 20).filter((n) => n >= 11 && n <= 20),
        part3: collectQnums(pc.part3, 30).filter((n) => n >= 21 && n <= 30),
        part4: collectQnums(pc.part4, 40).filter((n) => n >= 31 && n <= 40),
    };
    const lIssues: string[] = [];
    const ranges = {
        part1: [1, 10],
        part2: [11, 20],
        part3: [21, 30],
        part4: [31, 40],
    } as const;
    for (const [part, [lo, hi]] of Object.entries(ranges)) {
        const have = lNums[part as keyof typeof lNums];
        const miss: number[] = [];
        for (let n = lo; n <= hi; n++) {
            if (!have.includes(n)) miss.push(n);
        }
        if (miss.length) {
            lIssues.push(`${part}: thiếu UI câu ${miss.join(",")}`);
        }
    }
    const allL = [
        ...lNums.part1,
        ...lNums.part2,
        ...lNums.part3,
        ...lNums.part4,
    ];
    if (allL.length !== 40) {
        lIssues.push(`Tổng ${allL.length}/40 câu có ô trả lời trên UI`);
    }

    const mashParts: string[] = [];
    for (const part of ["part1", "part4"] as const) {
        const p = pc[part] as { sections?: Array<{ title?: string; content?: { text?: string }[]; nodes?: unknown[] }> } | undefined;
        if (!p?.sections) continue;
        for (const s of p.sections) {
            if (s.nodes?.length) continue;
            if (mashedContent(s.content)) {
                mashParts.push(
                    `${part} "${(s.title ?? "(no title)").slice(0, 40)}"`,
                );
            }
        }
    }
    for (const part of ["part2", "part3"] as const) {
        const nc = (pc[part] as { notesCompletion?: { sections?: Array<{ content?: { text?: string }[] }> } })?.notesCompletion;
        if (!nc?.sections) continue;
        for (const s of nc.sections) {
            if (mashedContent(s.content)) {
                mashParts.push(`${part} notesCompletion`);
            }
        }
    }
    if (mashParts.length) {
        listeningRender.push({
            key,
            issues: [`Blob 1 đoạn (render linear sẽ dính): ${mashParts.join("; ")}`],
        });
    }
    if (lIssues.length) {
        listeningData.push({ key, issues: lIssues });
    }
}

console.log(JSON.stringify({
    summary: {
        readingCritical: readingCritical.length,
        readingMinor: readingMinor.length,
        listeningDataIssues: listeningData.length,
        listeningRenderIssues: listeningRender.length,
        totalTests: tests.length,
    },
    readingCritical,
    readingMinor,
    listeningData,
    listeningRender,
}, null, 2));
