import "server-only";

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { GOOGLE_TTS_CHUNK_MAX } from "@/lib/google-tts-chunk";

const ALLOWED_LANGS = new Set(["en", "vi", "en-US", "en-GB", "en-AU", "vi-VN"]);

export function normalizeGoogleTtsLang(lang: string): string {
  const l = lang.trim().toLowerCase();
  if (l.startsWith("vi")) return "vi";
  if (l === "en-gb") return "en-GB";
  if (l === "en-au") return "en-AU";
  return "en";
}

function cacheDir(): string {
  const override = process.env.GOOGLE_TTS_CACHE_DIR?.trim();
  if (override) return override;
  return path.join(process.cwd(), ".data", "google-tts-cache");
}

function cachePath(lang: string, text: string): string {
  const h = createHash("sha256")
    .update(`${lang}\0${text}`)
    .digest("hex");
  return path.join(cacheDir(), `${h}.mp3`);
}

export async function fetchGoogleTranslateTtsMp3(
  text: string,
  lang: string,
): Promise<Buffer> {
  const spoken = text.replace(/\s+/g, " ").trim().slice(0, GOOGLE_TTS_CHUNK_MAX);
  if (!spoken) throw new Error("empty_text");

  const tl = normalizeGoogleTtsLang(lang);
  if (!ALLOWED_LANGS.has(lang) && !ALLOWED_LANGS.has(tl)) {
    throw new Error("unsupported_lang");
  }

  if (process.env.GOOGLE_TTS_DISK_CACHE !== "0") {
    try {
      const cached = await readFile(cachePath(tl, spoken));
      if (cached.length > 0) return cached;
    } catch {
      /* miss */
    }
  }

  const url = new URL("https://translate.googleapis.com/translate_tts");
  url.searchParams.set("ie", "UTF-8");
  url.searchParams.set("client", "gtx");
  url.searchParams.set("tl", tl);
  url.searchParams.set("q", spoken);

  const res = await fetch(url.toString(), {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (compatible; KenWorkspace/1.0; +https://kentranworkspace.netlify.app)",
    },
    signal: AbortSignal.timeout(12_000),
  });

  if (!res.ok) {
    throw new Error(`google_tts_http_${res.status}`);
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length < 64) {
    throw new Error("google_tts_empty");
  }

  if (process.env.GOOGLE_TTS_DISK_CACHE !== "0") {
    try {
      const file = cachePath(tl, spoken);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, buffer);
    } catch {
      /* ignore */
    }
  }

  return buffer;
}
