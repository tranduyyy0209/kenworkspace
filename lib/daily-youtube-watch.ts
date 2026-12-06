/**
 * Daily task: watch English videos on /videos, counted in minutes of actual
 * playback (components/youtube-player.tsx adds one per 60 s played).
 * Only videos with English captions count; cannot be ticked by hand.
 */
export const YOUTUBE_WATCH_TASK_ID = "watch_youtube";
export const YOUTUBE_WATCH_COUNTER_KEY = "youtube_minutes";
export const YOUTUBE_WATCH_DAILY_LABEL = "English video";
export const YOUTUBE_WATCH_DAILY_TARGET = 30;
export const YOUTUBE_WATCH_HREF = "/videos";
