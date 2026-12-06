/**
 * Stored OpenAI translations of bongda.com.vn stories
 * (public.bongda_translations, scripts/sql/bongda_translations.sql).
 * Every call degrades to "nothing stored" until the table exists.
 */
import { pgOne, pgRows } from "@/lib/chess/puzzles-api/db";

export interface StoredTranslation {
  title: string;
  html: string;
  model: string | null;
  title_vi: string | null;
  html_vi: string | null;
  published_at: string | null;
}

export async function getStoredTranslation(url: string): Promise<StoredTranslation | null> {
  try {
    return await pgOne<StoredTranslation>(
      `SELECT title, html, model, title_vi, html_vi, published_at FROM public.bongda_translations WHERE url = $1`,
      [url],
    );
  } catch (e) {
    console.warn("[bongda] stored translation unavailable:", e instanceof Error ? e.message : e);
    return null;
  }
}

export async function storeTranslation(url: string, t: StoredTranslation): Promise<void> {
  try {
    await pgRows(
      `INSERT INTO public.bongda_translations (url, title, html, model, title_vi, html_vi, published_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (url) DO UPDATE SET title = EXCLUDED.title, html = EXCLUDED.html,
         model = EXCLUDED.model, title_vi = EXCLUDED.title_vi, html_vi = EXCLUDED.html_vi,
         published_at = EXCLUDED.published_at, created_at = now()`,
      [url, t.title, t.html, t.model, t.title_vi, t.html_vi, t.published_at],
    );
  } catch (e) {
    console.warn("[bongda] could not store translation (run scripts/sql/bongda_translations.sql):", e instanceof Error ? e.message : e);
  }
}
