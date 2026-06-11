export type VttCue = {
    start: number;
    end: number;
    text: string;
};

/** Parse WebVTT / SRT-style timestamp to seconds. */
export function parseVttTimestamp(ts: string): number {
    const t = ts.trim().replace(",", ".");
    const parts = t.split(":");
    let h = 0;
    let m = 0;
    let s = 0;
    let ms = 0;
    if (parts.length === 3) {
        h = Number(parts[0]);
        m = Number(parts[1]);
        const [sec, frac = "0"] = parts[2]!.split(".");
        s = Number(sec);
        ms = Number(frac.padEnd(3, "0").slice(0, 3));
    }
    else if (parts.length === 2) {
        m = Number(parts[0]);
        const [sec, frac = "0"] = parts[1]!.split(".");
        s = Number(sec);
        ms = Number(frac.padEnd(3, "0").slice(0, 3));
    }
    if (![h, m, s, ms].every((n) => Number.isFinite(n))) {
        return 0;
    }
    return h * 3600 + m * 60 + s + ms / 1000;
}

function stripCueMarkup(text: string): string {
    return text
        .replace(/<[^>]+>/g, "")
        .replace(/&nbsp;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .trim();
}

/** Minimal WebVTT cue parser (enough for OpenSubtitles + uploaded .srt/.vtt). */
export function parseVttCues(vtt: string): VttCue[] {
    const normalized = vtt.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const body = normalized.replace(/^WEBVTT[^\n]*\n*/i, "");
    const blocks = body.split(/\n{2,}/);
    const cues: VttCue[] = [];

    for (const block of blocks) {
        const lines = block.split("\n").map((l) => l.trimEnd());
        const timeIdx = lines.findIndex((l) => l.includes("-->"));
        if (timeIdx < 0) {
            continue;
        }
        const tm = /^(.+?)\s*-->\s*(.+?)(?:\s+.*)?$/.exec(lines[timeIdx]!.trim());
        if (!tm) {
            continue;
        }
        const start = parseVttTimestamp(tm[1]!);
        const end = parseVttTimestamp(tm[2]!);
        const text = stripCueMarkup(lines.slice(timeIdx + 1).join("\n"));
        if (!text || end <= start) {
            continue;
        }
        cues.push({ start, end, text });
    }

    return cues.sort((a, b) => a.start - b.start);
}

export function findActiveCueText(cues: VttCue[], timeSec: number): string {
    const active = cues.filter((c) => timeSec >= c.start && timeSec < c.end);
    return active.map((c) => c.text).join("\n");
}

/** Index of the cue at or before `timeSec` (for transcript highlight). */
export function activeCueIndex(cues: VttCue[], timeSec: number): number {
    for (let i = cues.length - 1; i >= 0; i--) {
        if (timeSec >= cues[i]!.start) {
            return i;
        }
    }
    return -1;
}

/** Prefer the in-range cue (matches overlay); fall back to the most recent started cue. */
export function findActiveCueIndex(cues: VttCue[], timeSec: number): number {
    for (let i = 0; i < cues.length; i++) {
        const c = cues[i]!;
        if (timeSec >= c.start && timeSec < c.end) {
            return i;
        }
    }
    return activeCueIndex(cues, timeSec);
}
