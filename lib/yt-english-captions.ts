/**
 * Whether the video on /videos has English captions, as found by the
 * transcript panel (components/youtube/youtube-learn-sidebar.tsx). The
 * player counts "English video" minutes only for videos marked true.
 */
const status = new Map<string, boolean>();

export function setEnglishCaptions(videoId: string, hasEnglish: boolean): void {
  status.set(videoId, hasEnglish);
}

/** True only once the transcript loaded and is English; unknown counts as false. */
export function hasEnglishCaptions(videoId: string): boolean {
  return status.get(videoId) === true;
}
