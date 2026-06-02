export type PublicSpeakingListItem = {
  shareId: string;
  questionId: string;
  questionText: string;
  part: string;
  topicName: string;
  updatedAt: string;
};

export async function getPublicSpeakingList(): Promise<PublicSpeakingListItem[]> {
  try {
    const res = await fetch("/api/ielts-speaking/public", { cache: "no-store" });
    if (!res.ok) return [];
    const data = await res.json();
    if (!Array.isArray(data)) return [];
    return data.filter(
      (r): r is PublicSpeakingListItem =>
        r != null &&
        typeof r === "object" &&
        typeof (r as PublicSpeakingListItem).shareId === "string" &&
        typeof (r as PublicSpeakingListItem).questionText === "string",
    );
  } catch {
    return [];
  }
}
