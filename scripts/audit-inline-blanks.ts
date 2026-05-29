import { getReadingContent } from "../lib/reading-content";
import { getPartContent } from "../lib/listening-part-content";
import {
    parseNotesSection,
    type NotesNode,
} from "../lib/listening-notes-schema";

function isLikelyOrphanSuffix(text: string): boolean {
    const t = text.trim();
    if (!t) return false;
    if (/^(●|•|–|-)\s/.test(t)) return false;
    if (/^[A-Z][A-Z0-9\s'-]{2,}$/.test(t)) return false;
    if (/^[A-Z][a-zA-Z0-9\s()-]+:\s*$/.test(t) && t.length <= 45) return false;
    if (/^Trip\s+(One|Two|Three)\b/i.test(t)) return false;
    if (
        /^[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2}\s*$/.test(t) &&
        !/[.!?]/.test(t) &&
        t.split(/\s+/).length <= 3
    ) {
        return false;
    }
    if (/^[a-z("'/(]/.test(t)) return true;
    if (/^[.,;:]\s*[a-z]/i.test(t)) return true;
    if (
        /^(or|and|to|of|in|at|for|with|where|when|while|that|which|who|was|were|is|are|a|an|the)\s/i.test(
            t,
        )
    ) {
        return true;
    }
    return false;
}

function shouldMergeSuffixAfterBlank(
    partsBeforeBlank: Array<{ type: string; text?: string }>,
    suffixText: string,
): boolean {
    if (!isLikelyOrphanSuffix(suffixText)) return false;
    const suffix = suffixText.trim();
    if (/^(or|and|to|of|in|at|for|with|where|when|a|an|the)\s/i.test(suffix)) {
        return true;
    }
    const beforeBlank = partsBeforeBlank
        .filter((p) => p.type === "text" && p.text)
        .map((p) => p.text!)
        .join("");
    if (/,\s*$/.test(beforeBlank)) return true;
    if (
        /\b(the|a|an|as|in|to|for|with|of|at|from|by|such|into|onto|upon|like)\s*$/i.test(
            beforeBlank.trimEnd(),
        )
    ) {
        return true;
    }
    if (/^[a-z("'/(]/.test(suffix) && suffix.length <= 30) return true;
    return false;
}

function orphanSuffixIssues(nodes: NotesNode[]): string[] {
    const issues: string[] = [];
    for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        if (node.type !== "bullet" && node.type !== "row") continue;
        const last = node.parts[node.parts.length - 1];
        if (last?.type !== "blank") continue;
        const next = nodes[i + 1];
        if (!next || (next.type !== "bullet" && next.type !== "row")) continue;
        const first = next.parts[0];
        if (first?.type !== "text") continue;
        if (next.parts.some((p) => p.type === "blank")) continue;
        if (
            shouldMergeSuffixAfterBlank(
                node.parts.slice(0, -1),
                first.text,
            )
        ) {
            issues.push(
                `Q${last.qNum}: "${first.text.trim().slice(0, 55)}"`,
            );
        }
    }
    return issues;
}

const tests: string[] = [];
for (let b = 10; b <= 20; b++) {
    for (let t = 1; t <= 4; t++) {
        tests.push(`cambridge-${b}|test-${t}`);
    }
}

const readingIssues: Array<{ key: string; issues: string[] }> = [];
const listeningIssues: Array<{ key: string; issues: string[] }> = [];

for (const key of tests) {
    const [setId, testId] = key.split("|");

    const reading = getReadingContent(setId, testId);
    const rIss: string[] = [];
    if (reading) {
        for (const part of [1, 2, 3] as const) {
            for (const block of reading.parts[part].blocks) {
                if (block.type === "notes" && block.sections?.length) {
                    for (const sec of block.sections) {
                        const iss = orphanSuffixIssues(sec.nodes);
                        for (const x of iss) {
                            rIss.push(`P${part} notes: ${x}`);
                        }
                    }
                }
            }
        }
    }
    if (rIss.length) readingIssues.push({ key, issues: rIss });

    const pc = getPartContent(setId, testId);
    const lIss: string[] = [];
    const checkSections = (
        sections:
            | Array<{
                  title?: string;
                  content?: { text?: string; blank?: number }[];
                  nodes?: NotesNode[];
              }>
            | undefined,
        label: string,
        keepDash = false,
    ) => {
        if (!sections) return;
        for (const sec of sections) {
            if (sec.nodes?.length) {
                for (const x of orphanSuffixIssues(sec.nodes)) {
                    lIss.push(`${label} "${sec.title ?? ""}": ${x}`);
                }
                continue;
            }
            if (!sec.content?.length) continue;
            const parsed = parseNotesSection(sec.content as never, {
                sectionTitle: sec.title,
                keepDashBullet: keepDash,
            });
            for (const x of orphanSuffixIssues(parsed.nodes)) {
                lIss.push(`${label} "${sec.title ?? ""}": ${x}`);
            }
        }
    };

    checkSections(
        (pc.part1 as { sections?: Parameters<typeof checkSections>[0] })?.sections,
        "part1",
    );
    checkSections(
        (pc.part4 as { sections?: Parameters<typeof checkSections>[0] })?.sections,
        "part4",
        true,
    );
    checkSections(
        (pc.part2 as { notesCompletion?: { sections: Parameters<typeof checkSections>[0] } })
            ?.notesCompletion?.sections,
        "part2",
    );
    checkSections(
        (pc.part3 as { notesCompletion?: { sections: Parameters<typeof checkSections>[0] } })
            ?.notesCompletion?.sections,
        "part3",
    );

    if (lIss.length) listeningIssues.push({ key, issues: lIss });
}

console.log(
    JSON.stringify(
        {
            summary: {
                totalTests: tests.length,
                readingTestsWithOrphanSuffix: readingIssues.length,
                listeningTestsWithOrphanSuffix: listeningIssues.length,
            },
            readingIssues,
            listeningIssues,
        },
        null,
        2,
    ),
);
