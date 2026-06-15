import type { IeltsHubCard } from "@/lib/ielts-hub-types";
import type { IeltsHubCardProgress } from "@/lib/ielts-hub-card-progress";
import {
  speakingCamProgressKey,
  type SpeakingCamHubEntry,
} from "@/lib/speaking-cam-hub-progress";

export function resolveSpeakingCamCardProgress(
  card: IeltsHubCard,
  entry: SpeakingCamHubEntry | undefined,
): IeltsHubCardProgress | null {
  if (!entry || entry.status === "not_started") return null;

  if (entry.hasMockSession && entry.mockOverallBand != null) {
    return {
      status: entry.status,
      primary: `Band ${entry.mockOverallBand}`,
      secondary: "Mock",
    };
  }

  if (entry.practiceComplete && entry.practiceOverallBand != null) {
    return {
      status: entry.status,
      primary: `Band ${entry.practiceOverallBand}`,
    };
  }

  if (card.kind === "section" && card.part) {
    const partKey = String(card.part) as "1" | "2" | "3";
    const partScore = entry.parts?.[partKey];
    if (partScore?.band != null) {
      return {
        status: entry.status,
        primary: `Band ${partScore.band}`,
      };
    }
  }

  if (entry.status === "in_progress") {
    return {
      status: entry.status,
      primary: `${entry.recordedCount}/${entry.totalCount}`,
    };
  }

  if (entry.recordedCount >= entry.totalCount && entry.totalCount > 0) {
    return { status: "done_strong", primary: "Done" };
  }

  return { status: entry.status, primary: "Done" };
}

export function speakingCamProgressKeyFromCard(
  card: IeltsHubCard,
): string | null {
  const parts = card.id.split("|");
  const setId = parts[1];
  const testId = parts[2];
  if (!setId || !testId) return null;
  return speakingCamProgressKey(setId, testId);
}
