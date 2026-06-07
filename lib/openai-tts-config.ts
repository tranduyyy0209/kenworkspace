/** Shared OpenAI TTS settings — female voice, HD model for natural playback. */
export const OPENAI_TTS_MODEL = "tts-1-hd" as const;

/** Soft female voice (OpenAI TTS). */
export const OPENAI_TTS_VOICE = "shimmer" as const;

/** 0.25–4.0 — slower for vocab / listening practice. */
export const OPENAI_TTS_SPEED = 0.82;

/** Bump when voice/model/speed changes so client audio cache refreshes. */
export const OPENAI_TTS_CACHE_VERSION = "shimmer-hd-s082-v1";
