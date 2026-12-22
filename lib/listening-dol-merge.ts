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

const normText = (t: unknown) => String(t ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function mergeSingleChoice(
    current: SingleChoiceBlock | undefined,
    incoming: SingleChoiceBlock | undefined,
    /** Question numbers other blocks of the part already use. */
    taken: Set<number>,
): SingleChoiceBlock | undefined {
    if (!incoming) return current;
    // Some DOL patches number a block from the part's first question (21) when
    // it really is 27-30: such questions repeat ones already there, or take
    // numbers another block has. Leave those out (they rendered twice).
    const fresh = (q: SingleChoiceBlock["questions"][number], have: Iterable<SingleChoiceBlock["questions"][number]>) => {
        if (taken.has(q.qNum)) return false;
        const t = normText(q.text);
        for (const h of have) if (t && normText(h.text) === t) return false;
        return true;
    };
    if (!current) {
        const kept: SingleChoiceBlock["questions"] = [];
        for (const q of incoming.questions) if (fresh(q, kept)) kept.push(q);
        return kept.length ? { ...incoming, questions: kept } : undefined;
    }
    const byQ = new Map<number, SingleChoiceBlock["questions"][number]>();
    for (const q of current.questions) byQ.set(q.qNum, q);
    for (const q of incoming.questions) {
        if (!byQ.has(q.qNum) && fresh(q, byQ.values())) byQ.set(q.qNum, q);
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

        // Numbers the part's other blocks already use.
        const taken = new Set<number>();
        for (const [k, v] of Object.entries(merged)) {
            if (k !== key) for (const n of collectBlanks(v, lo, hi)) taken.add(n);
        }

        if (key === "singleChoice") {
            const next = mergeSingleChoice(
                curVal as SingleChoiceBlock | undefined,
                dolVal as SingleChoiceBlock,
                taken,
            );
            if (next) merged[key] = next;
            continue;
        }

        const dolNums = collectBlanks(dolVal, lo, hi);
        // A block whose questions another block already has would show them twice.
        if (dolNums.some((n) => taken.has(n))) continue;
        const curCount = curVal ? collectBlanks(curVal, lo, hi).length : 0;
        if (!curVal || dolNums.length > curCount) {
            merged[key] = dolVal;
        }
    }
    return dropRenumberedCopies(merged, lo, hi);
}

function itemTexts(block: unknown): string[] {
    const b = block as { items?: { text?: unknown }[]; questions?: { text?: unknown }[] } | null;
    return (b?.items ?? b?.questions ?? []).map((i) => normText(i.text)).filter(Boolean);
}

/**
 * A block that repeats another block's questions (same wording) under numbers a
 * third block uses is a mis-numbered copy (e.g. 27-30 again as 21-24): drop it.
 */
export function dropRenumberedCopies(
    merged: Record<string, unknown>,
    lo: number,
    hi: number,
): Record<string, unknown> {
    const out = { ...merged };
    for (const key of Object.keys(out)) {
        const texts = itemTexts(out[key]);
        if (texts.length < 2) continue;
        const nums = collectBlanks(out[key], lo, hi);
        const twin = Object.keys(out).find((k) => {
            if (k === key) return false;
            const other = new Set(itemTexts(out[k]));
            return texts.filter((t) => other.has(t)).length >= Math.ceil(texts.length * 0.75);
        });
        if (!twin) continue;
        const twinNums = new Set(collectBlanks(out[twin], lo, hi));
        // Only the copy whose numbers are not its twin's, and clash with another block.
        if (nums.every((n) => twinNums.has(n))) continue;
        const clash = Object.keys(out).some(
            (k) => k !== key && k !== twin && collectBlanks(out[k], lo, hi).some((n) => nums.includes(n)),
        );
        if (clash) delete out[key];
    }
    return out;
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
