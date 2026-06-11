/** Shared OpenAI TTS settings — female voice, HD model for natural playback. */
export const OPENAI_TTS_MODEL = "tts-1-hd" as const;

/** Faster model for long article chunks (Netlify function time limits). */
export const OPENAI_TTS_ARTICLE_MODEL = "tts-1" as const;

/** Soft female voice (OpenAI TTS). */
export const OPENAI_TTS_VOICE = "shimmer" as const;

/** 0.25–4.0 — slower for vocab / listening practice. */
export const OPENAI_TTS_SPEED = 0.82;

/** Article listen — slightly faster; chunks are small so quality stays OK. */
export const OPENAI_TTS_ARTICLE_SPEED = 0.94;

/**
 * Article chunk size — balance OpenAI latency vs Netlify function timeout.
 * Client synthesizes chunks on demand with a small lookahead (see article-tts-client.ts).
 */
export const OPENAI_TTS_ARTICLE_CHUNK_MAX = 900;

/** Bump when voice/model/speed/chunking changes so client audio cache refreshes. */
export const OPENAI_TTS_CACHE_VERSION = "article-tts-v5-ondemand-v1";
