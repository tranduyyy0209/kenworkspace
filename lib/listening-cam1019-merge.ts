import { listeningPartContentCam1019 } from "@/lib/listening-part-content-cam10-19";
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

/** Prefer cam10–19 scrape overlay when it has more answer slots in range. */
export function mergeCam1019Overlay(
    result: PartContentMap,
    key: string,
): PartContentMap {
    const overlay =
        listeningPartContentCam1019[
            key as keyof typeof listeningPartContentCam1019
        ];
    if (!overlay) return result;

    let merged = { ...result };
    for (const partKey of ["part1", "part2", "part3", "part4"] as const) {
        const oPart = (overlay as Record<string, unknown>)[partKey];
        if (!oPart) continue;
        const [lo, hi] = partRange(partKey);
        const current = merged[partKey];
        const currentCount = current ? collectBlanks(current, lo, hi).length : 0;
        const overlayCount = collectBlanks(oPart, lo, hi).length;
        if (overlayCount > currentCount) {
            merged = { ...merged, [partKey]: oPart as PartContentMap[typeof partKey] };
        }
    }
    return merged;
}
