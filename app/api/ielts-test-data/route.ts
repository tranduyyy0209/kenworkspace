import { NextResponse } from "next/server";

/**
 * Per-test slices of the big bundled IELTS data files (evidence, transcripts,
 * playback timelines). Exam pages fetch only the open test's slice instead of
 * downloading every test's data in their JS bundle.
 *
 * GET /api/ielts-test-data?kind=<kind>&setId=<id>&testId=<id>
 */
export const runtime = "nodejs";

const ID = /^[a-z0-9-]{1,80}$/i;

async function load(kind: string, setId: string, testId: string): Promise<unknown> {
  switch (kind) {
    case "listening-evidence": {
      const m = await import("@/lib/engnovate-listening-generated/evidence");
      return m.engnovateListeningEvidence[`${setId}|${testId}`] ?? null;
    }
    case "reading-evidence": {
      const m = await import("@/lib/engnovate-reading-generated/evidence");
      return (m.engnovateReadingEvidence as Record<string, unknown>)[`${setId}|${testId}`] ?? null;
    }
    case "listening-transcript": {
      if (setId === "cambridge-20" && testId === "test-3") {
        // Engnovate's copy of this test is empty; the real one is kept apart.
        const t3 = await import("@/lib/listening-transcript-cambridge-20-test-3");
        return t3.cambridge20Test3TranscriptHtml;
      }
      const m = await import("@/lib/engnovate-listening-generated/transcripts");
      return (m.engnovateTranscripts as Record<string, string>)[`${setId}:${testId}`] ?? null;
    }
    case "listening-timeline": {
      const [m, st] = await Promise.all([
        import("@/lib/listening-transcript-timelines-generated/timelines"),
        import("@/lib/listening-playback-generated/sentences"),
      ]);
      const all = m.listeningTranscriptTimelines as Record<string, Record<string, unknown>>;
      const parts: Record<string, unknown> = {};
      for (const part of [1, 2, 3, 4]) {
        const key = `${setId}:${testId}|${part}`;
        const sentences = st.listeningSentenceTimes[key];
        // Per-sentence times from Whisper words, for Dictation and Shadowing.
        if (all[key] !== undefined) parts[String(part)] = sentences ? { ...all[key], sentences } : all[key];
      }
      return parts;
    }
    case "listening-playback": {
      const [a, p, d] = await Promise.all([
        import("@/lib/listening-playback-generated/answers"),
        import("@/lib/listening-playback-generated/paragraphs"),
        import("@/lib/listening-playback-generated/durations"),
      ]);
      const answers: Record<string, unknown> = {};
      const paragraphs: Record<string, unknown> = {};
      const durations: Record<string, number> = {};
      for (const part of [1, 2, 3, 4]) {
        const key = `${setId}:${testId}|${part}`;
        const ans = (a.listeningAnswerTimelines as Record<string, unknown>)[key];
        const par = (p.listeningParagraphTimelines as Record<string, unknown>)[key];
        const dur = (d.listeningAudioDurations as Record<string, number>)[key];
        if (ans !== undefined) answers[key] = ans;
        if (par !== undefined) paragraphs[key] = par;
        if (dur !== undefined) durations[key] = dur;
      }
      return { answers, paragraphs, durations };
    }
    default:
      return undefined;
  }
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const kind = url.searchParams.get("kind") ?? "";
  const setId = url.searchParams.get("setId") ?? "";
  const testId = url.searchParams.get("testId") ?? "";
  if (!ID.test(setId) || !ID.test(testId)) {
    return NextResponse.json({ error: "Invalid setId/testId" }, { status: 400 });
  }
  const data = await load(kind, setId, testId);
  if (data === undefined) {
    return NextResponse.json({ error: "Unknown kind" }, { status: 400 });
  }
  return NextResponse.json(
    { data },
    {
      headers: {
        // Bundled, deploy-static data: let the browser/CDN cache it.
        "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
      },
    },
  );
}
