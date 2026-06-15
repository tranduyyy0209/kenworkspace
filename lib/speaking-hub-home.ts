import { formatIeltsBand } from "@/lib/ielts-speaking-feedback";
import { formatWritingHubRelativeTime } from "@/lib/writing-hub-card-progress";

export type SpeakingHubContinueSession = {
  label: string;
  detail: string | null;
  href: string;
  updatedAt: string;
};

export type SpeakingHubRecentRecording = {
  label: string;
  band: number | null;
  when: string | null;
  whenIso: string;
  href: string;
  kind: "topic" | "cam" | "mock";
};

export type SpeakingHubHomeData = {
  continueSession: SpeakingHubContinueSession | null;
  recentRecordings: SpeakingHubRecentRecording[];
};

function parseAttemptBand(raw: unknown): number | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const bandRaw = row.overall_band ?? row.score;
  return typeof bandRaw === "number" && Number.isFinite(bandRaw) ? bandRaw : null;
}

function parseAttemptTime(raw: unknown): string | null {
  if (!raw || typeof raw !== "object") return null;
  const practicedAt = (raw as { practicedAt?: unknown }).practicedAt;
  return typeof practicedAt === "string" ? practicedAt : null;
}

/** Client fetch for Speaking hub quick actions + recording history. */
export async function fetchSpeakingHubHome(): Promise<SpeakingHubHomeData> {
  try {
    const res = await fetch("/api/ielts-speaking/hub-home", {
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!res.ok) {
      return { continueSession: null, recentRecordings: [] };
    }
    return (await res.json()) as SpeakingHubHomeData;
  } catch {
    return { continueSession: null, recentRecordings: [] };
  }
}

export function formatSpeakingHubBand(band: number | null): string | null {
  if (band == null) return null;
  return formatIeltsBand(band);
}

export function formatSpeakingHubWhen(iso: string | null): string | null {
  return formatWritingHubRelativeTime(iso);
}

export { parseAttemptBand, parseAttemptTime };
