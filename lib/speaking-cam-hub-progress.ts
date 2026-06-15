import {
  ieltsExamHubBadgeClass,
  ieltsExamHubRowClass,
  type IeltsExamHubStatus,
} from "@/lib/ielts-exam-progress-shared";

import type { SpeakingCriteriaBandAverages } from "@/lib/ielts-speaking-feedback";

export type SpeakingCamHubPartScore = {
  band: number | null;
  criteria: SpeakingCriteriaBandAverages | null;
};

export type SpeakingCamHubEntry = {
  setId: string;
  testId: string;
  recordedCount: number;
  totalCount: number;
  hasMockSession: boolean;
  mockOverallBand: number | null;
  practiceOverallBand: number | null;
  practiceComplete: boolean;
  status: IeltsExamHubStatus;
  parts?: Partial<Record<"1" | "2" | "3", SpeakingCamHubPartScore>>;
};

export {
  ieltsExamHubBadgeClass as speakingCamHubBadgeClass,
  ieltsExamHubRowClass as speakingCamHubRowClass,
};

export function speakingCamProgressKey(setId: string, testId: string): string {
  return `${setId}:${testId}`;
}

export function getSpeakingCamHubStatus(input: {
  recordedCount: number;
  totalCount: number;
  hasMockSession: boolean;
  mockOverallBand: number | null;
  practiceOverallBand?: number | null;
  practiceComplete?: boolean;
}): IeltsExamHubStatus {
  if (input.hasMockSession) {
    const band = input.mockOverallBand;
    if (band != null && band >= 7.5) return "done_strong";
    if (band != null && band >= 6) return "done_mid";
    return "done_weak";
  }
  if (input.practiceComplete && input.practiceOverallBand != null) {
    const band = input.practiceOverallBand;
    if (band >= 7.5) return "done_strong";
    if (band >= 6) return "done_mid";
    return "done_weak";
  }
  if (input.totalCount > 0 && input.recordedCount >= input.totalCount) {
    return "done_strong";
  }
  if (input.recordedCount > 0) return "in_progress";
  return "not_started";
}

export async function getSpeakingCamHubMap(): Promise<
  Map<string, SpeakingCamHubEntry>
> {
  try {
    const res = await fetch("/api/ielts-speaking/cam-hub", {
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!res.ok) return new Map();
    const data = (await res.json()) as { tests?: SpeakingCamHubEntry[] };
    const map = new Map<string, SpeakingCamHubEntry>();
    for (const row of data.tests ?? []) {
      if (!row?.setId || !row?.testId) continue;
      map.set(speakingCamProgressKey(row.setId, row.testId), row);
    }
    return map;
  } catch {
    return new Map();
  }
}
