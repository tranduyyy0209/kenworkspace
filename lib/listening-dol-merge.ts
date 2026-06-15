import type { PartContentMap } from "@/lib/listening-part-content";

function collectBlanks(part: unknown, lo = 1, hi = 40): number[] {
    const nums: number[] = [];
    const walk = (o: unknown) => {
        if (!o || typeof o !== "object") return;
        if (Array.isArray(o)) {
            o.forEach(walk);
            return;
        }
        const r = o as Record<string, unknown>;
        if (typeof r.blank === "number" && r.blank >= lo && r.blank <= hi) {
            nums.push(r.blank);
        }
        if (typeof r.qNum === "number" && r.qNum >= lo && r.qNum <= hi) {
            nums.push(r.qNum);
        }
        if (Array.isArray(r.qNums)) {
            for (const n of r.qNums) {
                if (typeof n === "number" && n >= lo && n <= hi) nums.push(n);
            }
        }
        Object.values(r).forEach(walk);
    };
    walk(part);
    return [...new Set(nums)].sort((a, b) => a - b);
}

function partRange(partKey: string): [number, number] {
    switch (partKey) {
        case "part1":
            return [1, 10];
        case "part2":
            return [11, 20];
        case "part3":
            return [21, 30];
        case "part4":
            return [31, 40];
        default:
            return [1, 40];
    }
}

type SingleChoiceBlock = {
    instruction: string;
    questions: Array<{ qNum: number; text: string; options: unknown[] }>;
    title?: string;
};

function mergeSingleChoice(
    current: SingleChoiceBlock | undefined,
    incoming: SingleChoiceBlock | undefined,
): SingleChoiceBlock | undefined {
    if (!incoming) return current;
    if (!current) return incoming;
    const byQ = new Map<number, SingleChoiceBlock["questions"][number]>();
    for (const q of current.questions) byQ.set(q.qNum, q);
    for (const q of incoming.questions) {
        if (!byQ.has(q.qNum)) byQ.set(q.qNum, q);
    }
    return {
        ...current,
        instruction: current.instruction || incoming.instruction,
        questions: [...byQ.values()].sort((a, b) => a.qNum - b.qNum),
    };
}

function mergePart2Or3(
    current: Record<string, unknown> | undefined,
    incoming: Record<string, unknown>,
    lo: number,
    hi: number,
): Record<string, unknown> {
    const merged: Record<string, unknown> = { ...(current ?? {}) };
    for (const [key, dolVal] of Object.entries(incoming)) {
        if (!dolVal || typeof dolVal !== "object") continue;
        const curVal = merged[key];

        if (key === "singleChoice") {
            const next = mergeSingleChoice(
                curVal as SingleChoiceBlock | undefined,
                dolVal as SingleChoiceBlock,
            );
            if (next) merged[key] = next;
            continue;
        }

        const dolCount = collectBlanks(dolVal, lo, hi).length;
        const curCount = curVal ? collectBlanks(curVal, lo, hi).length : 0;
        if (!curVal || dolCount > curCount) {
            merged[key] = dolVal;
        }
    }
    return merged;
}

/** Apply DOL patches without overwriting better engnovate/cam1019 content. */
export function mergeDolPatch(
    result: PartContentMap,
    dolPatch: Record<string, unknown>,
): PartContentMap {
    let merged = { ...result };

    for (const partKey of ["part1", "part2", "part3", "part4"] as const) {
        const dolPart = dolPatch[partKey];
        if (!dolPart || typeof dolPart !== "object") continue;
        const [lo, hi] = partRange(partKey);
        const current = merged[partKey];

        if (partKey === "part1" || partKey === "part4") {
            if (!("sections" in dolPart)) continue;
            const currentCount = current ? collectBlanks(current, lo, hi).length : 0;
            const dolCount = collectBlanks(dolPart, lo, hi).length;
            if (dolCount > currentCount) {
                merged = { ...merged, [partKey]: dolPart };
            }
            continue;
        }

        merged = {
            ...merged,
            [partKey]: mergePart2Or3(
                current as Record<string, unknown> | undefined,
                dolPart as Record<string, unknown>,
                lo,
                hi,
            ) as PartContentMap[typeof partKey],
        };
    }

    return merged;
}
