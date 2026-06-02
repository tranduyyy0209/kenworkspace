/** Segment id for shared IELTS speaking Cam highlights (must match across pages). */
export function speakingCamSegmentId(part: "1" | "2" | "3" | string, number: number): string {
  return `speaking-p${part}-q${number}`;
}
