/**
 * Server-side indexing + retrieval for the work KB AI search (`kb_chunks`, scripts/sql/kb_chunks.sql).
 */
import OpenAI from "openai";
import { createOpenAI } from "@/lib/openai-client";
import type { SupabaseClient } from "@supabase/supabase-js";

export const KB_EMBED_MODEL = "text-embedding-3-small";
const CHUNK_TARGET_CHARS = 1200;
const CHUNK_MAX_CHARS = 1800;

/** Lowercase + strip Vietnamese diacritics so "the bi nuot" matches "thẻ bị nuốt". */
export function kbUnaccent(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

/** Decode entities without touching whitespace/newlines (lib/decode-html-entities collapses them). */
function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, "&");
}

type Block = { kind: "heading"; level: number; text: string } | { kind: "text"; text: string };

/** Flatten sanitized HTML into heading / text blocks (tables become "cell | cell" rows). */
function htmlToBlocks(html: string): Block[] {
  const marked = html
    // A paragraph that is only a bold label ending in ":" ("Khách đã kiểm tra xong ngày giờ:") starts
    // the next step / branch of a script: mark it "▶" so the answer keeps each step on its own line.
    .replace(/<p[^>]*>\s*<(strong|b)>([^<]*?:)\s*<\/\1>\s*<\/p>/gi, "<p>▶ $2</p>")
    .replace(/<h([1-6])[^>]*>/gi, "\n\u0001H$1")
    .replace(/<\/h[1-6]>/gi, "\u0002\n")
    .replace(/<\/(td|th)>/gi, " | ")
    .replace(/<\/(p|li|tr|div|blockquote|pre|table|ul|ol)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  const text = decodeEntities(marked);
  const blocks: Block[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\s*\|\s*$/, "").replace(/[ \t ]+/g, " ").trim();
    if (!line) continue;
    const h = /^\u0001H([1-6])([\s\S]*?)\u0002?$/.exec(line);
    if (h) {
      const t = h[2].replace(/[\u0001\u0002]/g, "").trim();
      if (t) blocks.push({ kind: "heading", level: Number(h[1]), text: t });
    } else {
      blocks.push({ kind: "text", text: line.replace(/[\u0001\u0002]/g, "") });
    }
  }
  return blocks;
}

/**
 * Verbatim "🔒" internal notes of one topic section (its top-level heading, e.g. "KB chuyển khoản nhầm"),
 * shown under the answer as-is so the agent never depends on the AI picking them into "Lưu ý".
 * Collected: everything under a "🔒…" heading, and each "🔒…" paragraph plus the list items /
 * "Lưu ý…" lines right after it. Customer scripts (💬 cases, quotes) are not notes.
 */
export function kbInternalNotes(html: string, topic: string): string[] {
  const blocks = htmlToBlocks(html);
  const start = blocks.findIndex((b) => b.kind === "heading" && b.text === topic);
  if (start < 0) return [];
  const level = (blocks[start] as { level: number }).level;
  const out: string[] = [];
  let mode: "none" | "heading" | "para" = "none";
  for (let i = start + 1; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.kind === "heading") {
      if (b.level <= level) break;
      mode = b.text.includes("🔒") ? "heading" : "none";
      continue;
    }
    const t = b.text.trim();
    if (t.startsWith("🔒")) {
      mode = "para";
      const body = t.replace(/^🔒\s*Ghi chú nội bộ[^:]*:\s*/u, "").replace(/^🔒\s*/u, "").trim();
      if (body) out.push(body);
      continue;
    }
    if (mode === "heading" || (mode === "para" && /^(- |Lưu ý)/.test(t))) out.push(t);
    else mode = "none";
  }
  return out;
}

export type KbChunk = { heading: string; content: string };

/** Sections smaller than this are merged with the following ones (keeps chunks meaningful for Q&A). */
const CHUNK_MIN_CHARS = 600;

/** `top` = outermost open heading: small sections are only merged inside the same top-level section,
 * so two separate topics (e.g. "KB quên mã PIN" and "KB cấp lại mật khẩu") never share a chunk. */
type Section = { heading: string; leaf: string; top: string; lines: string[] };

/**
 * Split by section headings, then:
 * - long sections are packed into ~CHUNK_TARGET_CHARS pieces (very long lines are cut);
 * - consecutive small sections are merged (their sub-heading kept as a line) so a chunk
 *   holds a whole idea instead of a 2-line fragment.
 */
export function kbHtmlToChunks(html: string): KbChunk[] {
  /** Open headings by level, so "Phí" under "Thẻ bị máy ATM giữ" becomes "Thẻ bị máy ATM giữ › Phí". */
  const path: { level: number; text: string }[] = [];
  const sections: Section[] = [{ heading: "", leaf: "", top: "", lines: [] }];
  for (const b of htmlToBlocks(html)) {
    if (b.kind === "heading") {
      while (path.length && path[path.length - 1].level >= b.level) path.pop();
      path.push({ level: b.level, text: b.text });
      sections.push({ heading: path.map((p) => p.text).join(" › "), leaf: b.text, top: path[0].text, lines: [] });
      continue;
    }
    let line = b.text;
    const sec = sections[sections.length - 1];
    while (line.length > CHUNK_MAX_CHARS) {
      sec.lines.push(line.slice(0, CHUNK_MAX_CHARS));
      line = line.slice(CHUNK_MAX_CHARS);
    }
    sec.lines.push(line);
  }

  const chunks: KbChunk[] = [];
  let cur: { heading: string; top: string; lines: string[]; len: number } | null = null;
  const flush = () => {
    const content = cur?.lines.join("\n").trim();
    if (cur && content) chunks.push({ heading: cur.heading, content });
    cur = null;
  };
  const size = (lines: string[]) => lines.reduce((n, l) => n + l.length + 1, 0);

  for (const sec of sections) {
    if (!sec.lines.length) continue;
    const secLen = size(sec.lines) + sec.leaf.length + 1;
    if (cur && cur.top === sec.top && cur.len < CHUNK_MIN_CHARS && cur.len + secLen <= CHUNK_TARGET_CHARS) {
      if (sec.leaf) cur.lines.push(sec.leaf);
      cur.lines.push(...sec.lines);
      cur.len += secLen;
      continue;
    }
    flush();
    for (const line of sec.lines) {
      const c = cur as { heading: string; top: string; lines: string[]; len: number } | null;
      if (c && c.len + line.length > CHUNK_TARGET_CHARS && c.len > 0) flush();
      if (!cur) cur = { heading: sec.heading, top: sec.top, lines: [], len: 0 };
      cur.lines.push(line);
      cur.len += line.length + 1;
    }
  }
  flush();
  return chunks;
}

export function kbEmbedInput(docTitle: string, c: { heading: string; content: string }): string {
  return `${docTitle}${c.heading ? ` > ${c.heading}` : ""}\n${c.content}`;
}

export async function kbEmbed(openai: OpenAI, inputs: string[]): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < inputs.length; i += 96) {
    const res = await openai.embeddings.create({ model: KB_EMBED_MODEL, input: inputs.slice(i, i + 96) });
    for (const d of res.data) out.push(d.embedding);
  }
  return out;
}

/** Rebuild a document's chunks + embeddings. Throws on failure (caller decides how to surface it). */
export async function kbIndexDocument(
  db: SupabaseClient,
  opts: { userId: string; docId: string; title: string; html: string },
): Promise<number> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) throw new Error("Missing OPENAI_API_KEY");
  const chunks = kbHtmlToChunks(opts.html);
  const embeddings = chunks.length
    ? await kbEmbed(createOpenAI({ apiKey }), chunks.map((c) => kbEmbedInput(opts.title, c)))
    : [];

  const del = await db.from("kb_chunks").delete().eq("doc_id", opts.docId).eq("user_id", opts.userId);
  if (del.error) throw del.error;
  if (!chunks.length) return 0;

  const rows = chunks.map((c, i) => ({
    doc_id: opts.docId,
    user_id: opts.userId,
    chunk_index: i,
    heading: c.heading,
    content: c.content,
    search_text: kbUnaccent(`${opts.title} ${c.heading} ${c.content}`),
    embedding: JSON.stringify(embeddings[i]),
  }));
  for (let i = 0; i < rows.length; i += 200) {
    const ins = await db.from("kb_chunks").insert(rows.slice(i, i + 200));
    if (ins.error) throw ins.error;
  }
  return rows.length;
}

/** Index without failing the request; returns a user-facing warning or null. */
export async function kbIndexDocumentSafe(
  db: SupabaseClient,
  opts: { userId: string; docId: string; title: string; html: string },
): Promise<string | null> {
  try {
    await kbIndexDocument(db, opts);
    return null;
  } catch (e) {
    console.error("[kb] index", e);
    return "Đã lưu, nhưng chưa lập chỉ mục cho AI tìm kiếm (đã chạy scripts/sql/kb_chunks.sql chưa?). Bấm Sửa → Lưu để thử lại.";
  }
}

/**
 * Words that carry no meaning for retrieval here (question filler, and words present in almost every
 * chunk such as "KH", "yêu cầu"). Matched on the ACCENTED text so "thẻ" (card) is never confused with "thế".
 */
const KB_STOP_PHRASES = [
  "như thế nào", "thế nào", "là gì", "bao giờ", "thông tin", "khách hàng", "yêu cầu", "những", "các", "của",
  "khi", "kh", "cần", "nào", "gì", "có", "không", "được", "và", "thì", "là", "cho", "với", "để", "trên",
  "trong", "này", "đó", "mình", "em", "anh", "chị", "ạ", "nhỉ", "vậy", "sao", "hãy", "giúp", "tôi",
];
const STOP_RE = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${KB_STOP_PHRASES.map((p) => p.replace(/ /g, "\\s+")).join("|")})(?![\\p{L}\\p{N}])`,
  "giu",
);

/**
 * Keyword query for Postgres `to_tsquery('simple', …)`: accent-free content words OR'ed, plus
 * adjacent-word phrases ("mo <-> khoa", "khoa <-> myvib") so chunks about the exact topic rank first.
 * Only [a-z0-9] tokens, so it can't be malformed.
 */
export function kbQueryParts(text: string): { terms: string[]; phrases: [string, string][] } {
  const segments = text.normalize("NFC").toLowerCase().replace(STOP_RE, " | ").split("|");
  const terms = new Set<string>();
  const phrases = new Map<string, [string, string]>();
  for (const seg of segments) {
    const words = kbUnaccent(seg)
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 2 && t.length <= 40);
    words.forEach((w, i) => {
      terms.add(w);
      if (i > 0) phrases.set(`${words[i - 1]} ${w}`, [words[i - 1], w]);
    });
  }
  return { terms: [...terms].slice(0, 25), phrases: [...phrases.values()].slice(0, 15) };
}

export function kbBuildTsQuery(text: string): string {
  const { terms, phrases } = kbQueryParts(text);
  const all = phrases.map(([a, b]) => `(${a} <-> ${b})`).concat(terms);
  if (all.length) return all.join(" | ");
  // Question made only of filler words: fall back to every token.
  return [...new Set(kbUnaccent(text).split(/[^a-z0-9]+/).filter((t) => t.length >= 2 && t.length <= 40))]
    .slice(0, 40)
    .join(" | ");
}

export type KbMatchRow = {
  id: number;
  doc_id: string;
  chunk_index: number;
  heading: string;
  content: string;
};

/**
 * Chunks containing the question's exact word pairs ("mo khoa", "khoa myvib"), best first.
 * Semantic search alone ranks every "khóa thẻ" chunk above a short "khóa MyVIB" note; this list
 * is fused with the hybrid results so exact-topic chunks are not lost.
 */
export async function kbPhraseMatches(db: SupabaseClient, userId: string, query: string): Promise<KbMatchRow[]> {
  const phrases = kbQueryParts(query).phrases.slice(0, 8);
  if (!phrases.length) return [];
  // One search per phrase, with its chunk count: rare phrases ("khoa myvib") weigh far more than
  // ones found everywhere ("xac nhan", "he thong").
  const [total, ...perPhrase] = await Promise.all([
    db.from("kb_chunks").select("id", { count: "exact", head: true }).eq("user_id", userId),
    ...phrases.map(([a, b]) =>
      db
        .from("kb_chunks")
        .select("id, doc_id, chunk_index, heading, content", { count: "exact" })
        .eq("user_id", userId)
        .textSearch("fts", `${a} <-> ${b}`, { config: "simple" })
        .limit(30),
    ),
  ]);
  const n = Math.max(1, total.count ?? 1);
  const score = new Map<number, number>();
  const byId = new Map<number, KbMatchRow>();
  for (const res of perPhrase) {
    if (res.error) {
      console.error("[kb] phrase search", res.error);
      continue;
    }
    const rows = (res.data ?? []) as KbMatchRow[];
    const df = Math.max(1, res.count ?? rows.length);
    if (df > n * 0.25) continue; // in >25% of chunks: says nothing about the topic
    const idf = Math.log(n / df);
    for (const r of rows) {
      byId.set(r.id, r);
      score.set(r.id, (score.get(r.id) ?? 0) + idf);
    }
  }
  return [...score.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => byId.get(id)!);
}

/** Content words of a heading or question ("KB chuyển khoản nhầm" → chuyen, khoan, nham). */
function kbTopicWords(text: string): Set<string> {
  const words = new Set(kbQueryParts(text).terms);
  words.delete("kb");
  words.delete("khach"); // in nearly every topic heading
  return words;
}

/**
 * Chunks whose TOPIC heading (the top-level heading, e.g. "KB chuyển khoản nhầm") is mostly covered
 * by the question's words, best first. A short note under an exact-topic heading otherwise loses to
 * long chunks that merely share words with the question ("chuyển nhầm … giao dịch báo thành công"
 * ranked every "chuyển tiền thành công nhưng chưa nhận được" chunk above "KB chuyển khoản nhầm").
 */
export async function kbHeadingMatches(
  db: SupabaseClient,
  userId: string,
  query: string,
  limit = 3,
): Promise<KbMatchRow[]> {
  const q = kbTopicWords(query);
  if (q.size < 2) return [];
  const heads = await db.from("kb_chunks").select("id, heading").eq("user_id", userId);
  if (heads.error) {
    console.error("[kb] heading search", heads.error);
    return [];
  }
  const scored: { id: number; cover: number; hits: number }[] = [];
  for (const r of (heads.data ?? []) as { id: number; heading: string | null }[]) {
    const top = (r.heading ?? "").split(" › ")[0];
    // Score the full topic and the topic without its "(…)" qualifiers ("KB quên mã PIN (chưa bị khoá)").
    let best: { cover: number; hits: number } | null = null;
    for (const t of [top, top.replace(/\([^)]*\)/g, " ")]) {
      const topic = kbTopicWords(t);
      if (topic.size < 2) continue;
      let hits = 0;
      for (const w of topic) if (q.has(w)) hits++;
      const cover = hits / topic.size;
      if (hits >= 2 && cover >= 0.6 && (!best || cover > best.cover)) best = { cover, hits };
    }
    if (best) scored.push({ id: r.id, ...best });
  }
  if (!scored.length) return [];
  scored.sort((a, b) => b.cover - a.cover || b.hits - a.hits || a.id - b.id);
  const ids = scored.slice(0, limit).map((s) => s.id);
  const full = await db.from("kb_chunks").select("id, doc_id, chunk_index, heading, content").in("id", ids);
  if (full.error) return [];
  const byId = new Map(((full.data ?? []) as KbMatchRow[]).map((r) => [r.id, r]));
  return ids.map((id) => byId.get(id)).filter((r): r is KbMatchRow => Boolean(r));
}

/** Reciprocal-rank fusion of the hybrid (semantic+keyword) list and the exact-phrase list. */
export function kbFuseMatches(hybrid: KbMatchRow[], phrase: KbMatchRow[], count: number, heading: KbMatchRow[] = []): KbMatchRow[] {
  const score = new Map<number, number>();
  const byId = new Map<number, KbMatchRow>();
  const add = (list: KbMatchRow[], weight: number) =>
    list.forEach((r, i) => {
      byId.set(r.id, r);
      score.set(r.id, (score.get(r.id) ?? 0) + weight / (20 + i));
    });
  add(hybrid, 1);
  // Exact rare phrases are strong evidence of the right topic; weigh them double so they can't be
  // pushed out by many loosely similar chunks.
  add(phrase, 2);
  // The question names the topic heading itself: strongest evidence of all.
  add(heading, 3);
  return [...score.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([id]) => byId.get(id)!);
}

/**
 * Self-heal: index any of the user's documents that have no chunks yet (e.g. uploaded before
 * kb_chunks.sql was run, or indexing failed at save time). Returns how many docs were indexed.
 */
const ensureInflight = new Map<string, Promise<number>>();

export function kbEnsureIndexed(db: SupabaseClient, userId: string): Promise<number> {
  // One run per user at a time: two quick questions must not index the same doc twice (duplicate chunks).
  const running = ensureInflight.get(userId);
  if (running) return running;
  const p = ensureIndexedOnce(db, userId).finally(() => ensureInflight.delete(userId));
  ensureInflight.set(userId, p);
  return p;
}

async function ensureIndexedOnce(db: SupabaseClient, userId: string): Promise<number> {
  const [docsRes, firstChunks] = await Promise.all([
    db.from("kb_documents").select("id").eq("user_id", userId),
    db.from("kb_chunks").select("doc_id").eq("user_id", userId).eq("chunk_index", 0),
  ]);
  if (docsRes.error || firstChunks.error) return 0;
  const indexed = new Set((firstChunks.data ?? []).map((r: { doc_id: string }) => String(r.doc_id)));
  const missing = (docsRes.data ?? [])
    .map((d: { id: string }) => String(d.id))
    .filter((id) => !indexed.has(id));
  if (!missing.length) return 0;

  const full = await db.from("kb_documents").select("id, title, html").eq("user_id", userId).in("id", missing);
  if (full.error) return 0;
  let n = 0;
  for (const d of (full.data ?? []) as { id: string; title: string; html: string | null }[]) {
    if (!d.html?.trim()) continue;
    try {
      await kbIndexDocument(db, { userId, docId: String(d.id), title: d.title ?? "", html: d.html });
      n++;
    } catch (e) {
      console.error("[kb] self-heal index", d.id, e);
    }
  }
  return n;
}
