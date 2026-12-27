import { MISTAKE_VOCAB_SET_NAME, isMistakeWhere } from "@/lib/ielts-mistakes/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchVocabDailyProgress } from "@/lib/push/vocab-daily-goal";
import {
  flashcardHeading,
  flashcardHeadingParenthetical,
  flashcardWordWithoutGloss,
  resolveFlashcardIpa,
} from "@/lib/flashcard-display";
import { parseFlashcardSenseSnapshot } from "@/lib/flashcard-sense-snapshot";
import { formatInTimeZone } from "date-fns-tz";
import {
  ensureWebPushConfigured,
  isWebPushConfigured,
  webpush,
} from "@/lib/push/web-push-config";
import { shouldDropPushSubscription } from "@/lib/push/should-drop-push-subscription";
import { getCalendarEventStorageTimeZone } from "@/lib/calendar/event-start-utc";
import { plainTextFromMaybeHtml } from "@/lib/vocab-gate-challenge";
import { isVocabPushQuietNow } from "@/lib/push/vocab-push-schedule";

/**
 * Local wall-clock hour (0–23) falls inside the vocab “quiet” window.
 * Default overnight 23:00–05:59 (first allowed send at 06:00), aligned with calendar storage TZ.
 * Override with VOCAB_PUSH_QUIET_START_HOUR / VOCAB_PUSH_QUIET_END_HOUR (`quietEnd` exclusive).
 * Set VOCAB_PUSH_QUIET_DISABLED=1 to send at any hour (for debugging).
 */
function readVocabQuietWindowFromEnv(): { start: number; end: number } | null {
  if (
    String(process.env.VOCAB_PUSH_QUIET_DISABLED ?? "").trim() === "1" ||
    String(process.env.VOCAB_PUSH_QUIET_DISABLED ?? "")
      .trim()
      .toLowerCase() === "true"
  ) {
    return null;
  }
  const parseHour = (raw: string | undefined, fallback: number): number => {
    if (raw === undefined || String(raw).trim() === "") return fallback;
    const n = Number(String(raw).trim());
    if (!Number.isInteger(n) || n < 0 || n > 23) return fallback;
    return n;
  };
  const start = parseHour(process.env.VOCAB_PUSH_QUIET_START_HOUR, 23);
  const end = parseHour(process.env.VOCAB_PUSH_QUIET_END_HOUR, 6);
  if (start === end) return null;
  return { start, end };
}

export type VocabItem = {
  word: string;
  explanation?: string;
  /** Back-compat: some sources store the definition in `definition`. */
  definition?: string;
  /** Brief 3-5 word definition for push notification title (e.g. "personal free time"). */
  shortDefinition?: string;
  example?: string;
  /**
   * Optional list of extra example sentences (same word, different usage).
   * Push rotates through the pool sequentially (by slot counter), no hash pick.
   */
  examples?: string[];
  /** Preferred: fully-formed sentences generated and stored ahead of time. */
  sentences?: string[];
  /** Part of speech abbreviation (N, V, Adj, Adv, etc.) */
  partOfSpeech?: string;
  /** US IPA for push title (flashcards / enriched topic items). */
  ipa?: string;
  /** From vocabulary notes (`flashcard_cards`); notification opens `/flashcards`. */
  pushOpenFlashcards?: boolean;
  /** User-marked active queue — prioritized in push rotation. */
  isActive?: boolean;
  /** `flashcard_cards.id` when sourced from vocabulary notes. */
  flashcardId?: string;
};

/** Push title — same shape as flashcard list: `lemma (pos. - /ipa/)`. */
export function formatVocabPushTitle(
  word: string,
  partOfSpeech?: string,
  ipa?: string | null,
): string {
  const { lemma, posLabel } = flashcardHeading(
    flashcardWordWithoutGloss(word),
    partOfSpeech,
  );
  const inner = flashcardHeadingParenthetical(posLabel, ipa);
  return inner ? `${lemma} (${inner})` : lemma;
}

export function normalizeWordKey(word: string): string {
  return word.trim().replace(/\s+/g, " ").toLowerCase();
}

function examplePoolForItem(item: VocabItem): string[] {
  const pool: string[] = [];
  const add = (s: unknown) => {
    if (typeof s !== "string") return;
    const t = s.trim();
    if (!t) return;
    if (!pool.some((x) => x.toLowerCase() === t.toLowerCase())) pool.push(t);
  };
  if (Array.isArray(item.sentences)) {
    for (const s of item.sentences) add(s);
  }
  add(item.example);
  if (Array.isArray(item.examples)) {
    for (const ex of item.examples) add(ex);
  }
  return pool;
}

/** Cycles examples in-order by slot index (no hash / pseudo-random). */
function pickExampleForPushBody(item: VocabItem, exampleSlot: number): string {
  const pool = examplePoolForItem(item);
  if (pool.length === 0) return "";
  const idx =
    pool.length <= 1
      ? 0
      : ((exampleSlot % pool.length) + pool.length) % pool.length;
  return pool[idx]!;
}

const PUSH_BODY_MAX = 240;

export function clampPushBody(s: string): string {
  // Preserve newlines (many notification clients support them) while still
  // normalizing excessive spaces/tabs.
  const t = s
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .trim();
  if (t.length <= PUSH_BODY_MAX) return t;
  return `${t.slice(0, Math.max(0, PUSH_BODY_MAX - 1))}…`;
}

function pickDefinitionLine(item: VocabItem): string {
  const shortDef =
    typeof item.shortDefinition === "string" ? item.shortDefinition.trim() : "";
  if (shortDef) return htmlToPlainPushText(shortDef);

  const legacyDef =
    typeof item.definition === "string" ? item.definition.trim() : "";
  if (legacyDef) return htmlToPlainPushText(legacyDef);

  const expl =
    typeof item.explanation === "string" ? item.explanation.trim() : "";
  if (expl) return htmlToPlainPushText(expl);

  return "";
}

/**
 * Visible notification body — many clients hide or collapse empty/whitespace-only bodies.
 * Prefer "definition + example", then example/sentences, then definition, then a short default.
 */
function pickBodyForPush(item: VocabItem, exampleSlot: number): string {
  const def = pickDefinitionLine(item);
  const exRaw = pickExampleForPushBody(item, exampleSlot).trim();
  const ex = exRaw ? htmlToPlainPushText(exRaw) : "";

  if (def && ex) return clampPushBody(`Def: ${def}\nEx: ${ex}`);
  if (ex) return clampPushBody(ex);
  if (def) return clampPushBody(def);
  return "Open to review.";
}

/** Vocab push cadence — one batch (up to 2 words) per bucket. */
const VOCAB_PUSH_BUCKET_MINUTES = 30;

function vocabPushBucket(minuteStep: number): string {
  const tz = getCalendarEventStorageTimeZone();
  const now = new Date();
  const dateKey = formatInTimeZone(now, tz, "yyyy-MM-dd");
  const hh = formatInTimeZone(now, tz, "HH");
  const mm = Number(formatInTimeZone(now, tz, "mm"));
  const bucketMm = Math.floor(mm / minuteStep) * minuteStep;
  const mmStr = String(bucketMm).padStart(2, "0");
  return `${dateKey}_${hh}:${mmStr}`;
}

/**
 * Dedup bucket: floor current time to the nearest 30-minute mark (:00, :30).
 * Prevents duplicate sends if the cron is called multiple times within the same window.
 */
function thirtyMinuteBucket(): string {
  return vocabPushBucket(VOCAB_PUSH_BUCKET_MINUTES);
}

/** @deprecated Gate sweep only — classic vocab push uses {@link thirtyMinuteBucket}. */
export function fifteenMinuteBucket(): string {
  return vocabPushBucket(15);
}

export async function tryLogVocabSent(
  db: SupabaseClient,
  userId: string,
  bucket: string,
): Promise<boolean> {
  const { error } = await db.from("calendar_reminder_sent").insert({
    user_id: userId,
    event_id: userId,
    kind: `vocab_${bucket}`,
  });
  if (error?.code === "23505") return false;
  if (error) throw error;
  return true;
}

async function removeDeadSubscription(db: SupabaseClient, endpoint: string) {
  await db.from("push_subscriptions").delete().eq("endpoint", endpoint);
}

const VOCAB_PAGE = 1000;
const IELTS_VOCAB_CACHE_TTL_MS = 10 * 60 * 1000;
let ieltsTopicVocabCache: VocabItem[] | null = null;
let ieltsTopicVocabCachedAt = 0;

export async function loadAllIeltsTopicVocab(
  db: SupabaseClient,
): Promise<VocabItem[]> {
  const now = Date.now();
  if (
    ieltsTopicVocabCache &&
    now - ieltsTopicVocabCachedAt < IELTS_VOCAB_CACHE_TTL_MS
  ) {
    return ieltsTopicVocabCache;
  }
  const allWordsRaw: VocabItem[] = [];
  for (let offset = 0; ; offset += VOCAB_PAGE) {
    const { data: vocabRows, error: vocabErr } = await db
      .from("ielts_topic_vocab")
      .select("items")
      .order("topic_id", { ascending: true })
      .range(offset, offset + VOCAB_PAGE - 1);
    if (vocabErr) throw vocabErr;
    const batch = vocabRows ?? [];
    for (const row of batch) {
      if (Array.isArray(row.items)) {
        for (const item of row.items as VocabItem[]) {
          if (typeof item?.word === "string" && item.word.trim()) {
            allWordsRaw.push(item);
          }
        }
      }
    }
    if (batch.length < VOCAB_PAGE) break;
  }
  const deduped = dedupeVocabItems(allWordsRaw);
  ieltsTopicVocabCache = deduped;
  ieltsTopicVocabCachedAt = now;
  return deduped;
}

function dedupeVocabItems(items: VocabItem[]): VocabItem[] {
  const seen = new Set<string>();
  const out: VocabItem[] = [];
  for (const item of items) {
    const key = normalizeWordKey(item.word);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/** With this many words of their own, the user gets no ready-made ones. */
const ENOUGH_OWN_WORDS = 5;

/** The user's own flashcards; ready-made IELTS words only fill in for a user with hardly any. */
export function buildSequentialVocabQueue(
  userWordsInOrder: VocabItem[],
  ieltsWordsInOrder: VocabItem[],
): VocabItem[] {
  const userDedup = dedupeVocabItems(userWordsInOrder);
  if (userDedup.length >= ENOUGH_OWN_WORDS) return userDedup;
  const userKeys = new Set(
    userDedup.map((w) => normalizeWordKey(w.word)).filter(Boolean),
  );
  const ieltsDedup = dedupeVocabItems(ieltsWordsInOrder);
  const ieltsTail = ieltsDedup.filter(
    (w) => !userKeys.has(normalizeWordKey(w.word)),
  );
  return [...userDedup, ...ieltsTail];
}

function coerceBigintishOffset(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return Math.max(0, Math.floor(raw));
  }
  if (typeof raw === "bigint") {
    try {
      return Math.max(0, Number(raw));
    } catch {
      return 0;
    }
  }
  if (
    typeof raw === "string" &&
    raw.trim() !== "" &&
    /^-?\d+$/.test(raw.trim())
  ) {
    return Math.max(0, Number(raw.trim()));
  }
  return 0;
}

const VOCAB_OFFSET_USER_CHUNK = 200;

/** Table missing or not exposed — deployment without `scripts/sql/vocab_push_cursor.sql`. */
function isMissingVocabPushCursorTable(err: unknown): boolean {
  const e = err as { code?: string; message?: string; details?: string; hint?: string };
  const code = String(e?.code ?? "").trim();
  const joined = [e?.message, e?.details, e?.hint]
    .filter((x): x is string => typeof x === "string")
    .join(" ")
    .toLowerCase();
  const mentionsTable = joined.includes("vocab_push_cursor");
  if (!mentionsTable) return false;
  if (code === "42P01" || code === "PGRST205") return true;
  return (
    joined.includes("does not exist") ||
    joined.includes("schema cache") ||
    joined.includes("could not find") ||
    joined.includes("relation") ||
    joined.includes("undefined table")
  );
}

export async function fetchVocabPushOffsets(
  db: SupabaseClient,
  userIds: string[],
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  for (const id of userIds) map.set(id, 0);
  if (userIds.length === 0) return map;

  for (let i = 0; i < userIds.length; i += VOCAB_OFFSET_USER_CHUNK) {
    const chunk = userIds.slice(i, i + VOCAB_OFFSET_USER_CHUNK);
    const { data, error } = await db
      .from("vocab_push_cursor")
      .select("user_id,word_offset")
      .in("user_id", chunk);
    if (error) {
      if (isMissingVocabPushCursorTable(error)) {
        console.warn(
          "[push] vocab_push_cursor unavailable — offsets default to 0. Apply scripts/sql/vocab_push_cursor.sql for sequential rotation.",
        );
        return map;
      }
      throw error;
    }
    for (const row of data ?? []) {
      const uid = row.user_id as string;
      map.set(uid, coerceBigintishOffset(row.word_offset));
    }
  }
  return map;
}

export async function bumpVocabPushOffset(
  db: SupabaseClient,
  userId: string,
  delta: number,
): Promise<void> {
  if (delta <= 0) return;

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const { data: row, error: selErr } = await db
      .from("vocab_push_cursor")
      .select("word_offset")
      .eq("user_id", userId)
      .maybeSingle();
    if (selErr) {
      if (isMissingVocabPushCursorTable(selErr)) {
        console.warn(
          "[push] vocab_push_cursor unavailable — cursor not advanced. Apply scripts/sql/vocab_push_cursor.sql.",
        );
        return;
      }
      throw selErr;
    }
    const cur = coerceBigintishOffset(row?.word_offset ?? 0);
    const next = cur + delta;
    const { error: upsertErr } = await db.from("vocab_push_cursor").upsert(
      {
        user_id: userId,
        word_offset: next,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    if (!upsertErr) return;
    if (isMissingVocabPushCursorTable(upsertErr)) {
      console.warn(
        "[push] vocab_push_cursor unavailable — cursor not advanced. Apply scripts/sql/vocab_push_cursor.sql.",
      );
      return;
    }
    if (attempt === 5) throw upsertErr;
  }
}

/** Strip HTML from flashcard fields for push body (server-safe, no DOM). */
function htmlToPlainPushText(html: string): string {
  return plainTextFromMaybeHtml(html);
}

export function flashcardRowToVocabItem(
  word: string,
  definition: string,
  example: string,
  partOfSpeech?: string,
  shortDefinition?: string,
  isActive?: boolean,
  ipa?: string | null,
  senseSnapshotRaw?: unknown,
  flashcardId?: string,
): VocabItem | null {
  const w = typeof word === "string" ? word.trim() : "";
  if (!w) return null;
  const snapshot = parseFlashcardSenseSnapshot(senseSnapshotRaw);
  const resolvedIpa = resolveFlashcardIpa({
    ipa: ipa ?? undefined,
    senseSnapshot: snapshot ?? undefined,
  });
  const item: VocabItem = {
    word: w,
    flashcardId: flashcardId?.trim() || undefined,
    pushOpenFlashcards: true,
    isActive: isActive === true,
    partOfSpeech: (partOfSpeech && partOfSpeech.toLowerCase() !== "other" && partOfSpeech.toLowerCase() !== "others") ? partOfSpeech : undefined,
    shortDefinition: shortDefinition || undefined,
    ipa: resolvedIpa,
  };
  // Persist definition so pushes can show "definition + example".
  const def = typeof definition === "string" ? definition.trim() : "";
  if (def) item.explanation = def.length > 800 ? `${def.slice(0, 797)}…` : def;
  // Use the dedicated example field for push body
  const ex = typeof example === "string" ? example.trim() : "";
  // Cards copied from the Mistake log have their source there instead.
  if (ex && !isMistakeWhere(htmlToPlainPushText(ex))) {
    item.example = ex.length > 500 ? `${ex.slice(0, 497)}…` : ex;
  }
  return item;
}

const FLASHCARD_USER_CHUNK = 120;

/**
 * The words to practise in sentences: all flashcards but the set copied from the
 * Mistake log (words to recognise in a test, often only pieces of a sentence).
 */
export async function loadUserFlashcardVocabByUserId(
  db: SupabaseClient,
  userIds: string[],
): Promise<Map<string, VocabItem[]>> {
  const byUser = new Map<string, VocabItem[]>();
  for (const id of userIds) byUser.set(id, []);

  if (userIds.length === 0) return byUser;

  for (let i = 0; i < userIds.length; i += FLASHCARD_USER_CHUNK) {
    const chunk = userIds.slice(i, i + FLASHCARD_USER_CHUNK);
    const { data: leftOut, error: setErr } = await db
      .from("flashcard_sets")
      .select("id")
      .in("user_id", chunk)
      .eq("name", MISTAKE_VOCAB_SET_NAME);
    if (setErr) throw setErr;
    const leftOutIds = new Set((leftOut ?? []).map((s) => s.id as string));
    const { data, error } = await db
      .from("flashcard_cards")
      .select(
        "user_id,set_id,id,created_at,word,definition,example,part_of_speech,short_definition,is_active,ipa,sense_snapshot",
      )
      .in("user_id", chunk)
      .order("user_id", { ascending: true })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });
    if (error) throw error;
    for (const row of data ?? []) {
      if (leftOutIds.has(row.set_id as string)) continue;
      const uid = row.user_id as string;
      const item = flashcardRowToVocabItem(
        row.word as string,
        (row.definition as string) ?? "",
        (row.example as string) ?? "",
        (row.part_of_speech as string) ?? undefined,
        (row.short_definition as string) ?? undefined,
        row.is_active === true,
        (row.ipa as string) ?? undefined,
        row.sense_snapshot,
        row.id as string,
      );
      if (!item) continue;
      const list = byUser.get(uid);
      if (list) list.push(item);
    }
  }

  for (const [uid, raw] of byUser) {
    byUser.set(uid, dedupeVocabItems(raw));
  }
  return byUser;
}

function pickVocabPayloadStrings(
  orderedQueue: VocabItem[],
  bucket: string,
  siteUrl: string,
  cursor: number,
): string[] {
  if (orderedQueue.length === 0) return [];

  const n = orderedQueue.length;
  const start = cursor % n;
  const count = Math.min(n, 2);
  const words: VocabItem[] = [];
  for (let i = 0; i < count; i++) {
    words.push(orderedQueue[(start + i) % n]!);
  }

  const base = siteUrl.replace(/\/$/, "");
  return words.map((w, slot) => {
    const path = w.pushOpenFlashcards ? "/flashcards" : "/ielts-speaking";

    const title = formatVocabPushTitle(w.word, w.partOfSpeech, w.ipa);
    const body = pickBodyForPush(w, cursor + slot);

    return JSON.stringify({
      title,
      body,
      url: `${base}${path}`,
      tag: `vocab-${bucket}-${slot}`,
    });
  });
}

export async function runVocabReminderSweep(
  db: SupabaseClient,
  siteUrl: string,
): Promise<{ sent: number; errors: number; skipped: string }> {
  try {
    return await runVocabReminderSweepImpl(db, siteUrl);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("runVocabReminderSweep", e);
    return { sent: 0, errors: 0, skipped: `error: ${msg}` };
  }
}

async function runVocabReminderSweepImpl(
  db: SupabaseClient,
  siteUrl: string,
): Promise<{ sent: number; errors: number; skipped: string }> {
  if (!isWebPushConfigured()) {
    return { sent: 0, errors: 0, skipped: "web-push not configured" };
  }

  ensureWebPushConfigured();

  if (isVocabPushQuietNow()) {
    const tz = getCalendarEventStorageTimeZone();
    const quietWin = readVocabQuietWindowFromEnv();
    const span = quietWin
      ? quietWin.start > quietWin.end
        ? `${quietWin.start}:00–${quietWin.end}:00 overnight`
        : `${quietWin.start}:00–${quietWin.end}:00`
      : "";
    return {
      sent: 0,
      errors: 0,
      skipped: span ? `vocab quiet hours (${span}, ${tz})` : "vocab quiet hours",
    };
  }

  const { data: subs, error: subErr } = await db
    .from("push_subscriptions")
    .select("user_id,endpoint,p256dh,auth");
  if (subErr) throw subErr;
  if (!subs?.length) {
    return { sent: 0, errors: 0, skipped: "no push subscriptions" };
  }

  const subsByUser = new Map<string, { endpoint: string; p256dh: string; auth: string }[]>();
  for (const s of subs) {
    const uid = s.user_id as string;
    if (!subsByUser.has(uid)) subsByUser.set(uid, []);
    subsByUser.get(uid)!.push({
      endpoint: s.endpoint as string,
      p256dh: s.p256dh as string,
      auth: s.auth as string,
    });
  }

  const bucket = thirtyMinuteBucket();

  // The cron runs every 15 min and this sends once per 30 min: first see who
  // still needs this bucket's words (not sent yet, today's goal not met), and
  // only load the word lists (the slow part) for them.
  const allUserIds = [...subsByUser.keys()];
  const { data: sentRows } = await db
    .from("calendar_reminder_sent")
    .select("user_id")
    .in("user_id", allUserIds)
    .eq("kind", `vocab_${bucket}`);
  const alreadySent = new Set((sentRows ?? []).map((r) => r.user_id as string));
  const pendingIds = allUserIds.filter((id) => !alreadySent.has(id));
  const progress = await Promise.all(pendingIds.map((id) => fetchVocabDailyProgress(db, id)));
  const subscribedUserIds = pendingIds.filter((_, i) => !progress[i]!.met);
  if (subscribedUserIds.length === 0) {
    return {
      sent: 0,
      errors: 0,
      skipped: alreadySent.size ? `deduped this 30m bucket (${alreadySent.size} users)` : "daily goal met",
    };
  }

  const [ieltsWords, flashByUser, vocabOffsets] = await Promise.all([
    loadAllIeltsTopicVocab(db),
    loadUserFlashcardVocabByUserId(db, subscribedUserIds),
    fetchVocabPushOffsets(db, subscribedUserIds),
  ]);
  const anyUserCards = [...flashByUser.values()].some((a) => a.length > 0);
  if (ieltsWords.length === 0 && !anyUserCards) {
    return { sent: 0, errors: 0, skipped: "no vocab items" };
  }

  let sent = 0;
  let errors = 0;
  let dedupedUsers = 0;
  let emptyQueueUsers = 0;

  for (const userId of subscribedUserIds) {
    const userSubs = subsByUser.get(userId) ?? [];
    const userWords = flashByUser.get(userId) ?? [];
    const queue = buildSequentialVocabQueue(userWords, ieltsWords);
    const payloads = pickVocabPayloadStrings(
      queue,
      bucket,
      siteUrl,
      vocabOffsets.get(userId) ?? 0,
    );
    if (payloads.length === 0) {
      emptyQueueUsers += 1;
      continue;
    }

    const shouldSend = await tryLogVocabSent(db, userId, bucket);
    if (!shouldSend) {
      dedupedUsers += 1;
      continue;
    }

    await bumpVocabPushOffset(db, userId, payloads.length);

    for (const sub of userSubs) {
      for (const payload of payloads) {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            payload,
            { TTL: 600, urgency: "normal" },
          );
          sent += 1;
        } catch (e: unknown) {
          errors += 1;
          const wpe = e as { statusCode?: number; body?: string };
          const errBody = typeof wpe.body === "string" ? wpe.body : undefined;
          if (shouldDropPushSubscription(wpe.statusCode, errBody)) {
            await removeDeadSubscription(db, sub.endpoint);
          }
        }
      }
    }
  }

  return {
    sent,
    errors,
    skipped:
      sent === 0 && dedupedUsers > 0
        ? `deduped this ${VOCAB_PUSH_BUCKET_MINUTES}m bucket (${dedupedUsers} users)`
        : sent === 0 && emptyQueueUsers > 0
          ? `empty queue (${emptyQueueUsers} users)`
          : "",
  };
}

type VocabTestPushResult = {
  sent: number;
  failed: number;
  skipped: string;
  /** True when no IELTS/flashcard vocab existed — a help payload was sent instead. */
  usedSample: boolean;
  /** Number of IELTS speaking topic vocab items found. */
  ieltsCount?: number;
  /** Number of user flashcard vocab items found. */
  flashcardCount?: number;
};

/**
 * Immediate push for debugging — does not write `calendar_reminder_sent` (no dedupe).
 */
export async function sendVocabTestPushToUser(
  db: SupabaseClient,
  userId: string,
  siteUrl: string,
): Promise<VocabTestPushResult> {
  if (!isWebPushConfigured()) {
    return {
      sent: 0,
      failed: 0,
      skipped: "web-push not configured",
      usedSample: false,
    };
  }
  ensureWebPushConfigured();

  const { data: subs, error: subErr } = await db
    .from("push_subscriptions")
    .select("endpoint,p256dh,auth")
    .eq("user_id", userId);
  if (subErr) throw subErr;
  if (!subs?.length) {
    return {
      sent: 0,
      failed: 0,
      skipped: "no push subscriptions",
      usedSample: false,
    };
  }

  const ieltsWords = await loadAllIeltsTopicVocab(db);
  const flashByUser = await loadUserFlashcardVocabByUserId(db, [userId]);
  const userWords = flashByUser.get(userId) ?? [];
  const vocabOffsets = await fetchVocabPushOffsets(db, [userId]);
  const cursor = vocabOffsets.get(userId) ?? 0;
  const bucket = thirtyMinuteBucket();
  const queue = buildSequentialVocabQueue(userWords, ieltsWords);
  const payloads = pickVocabPayloadStrings(queue, bucket, siteUrl, cursor);

  let usedSample = false;
  const toSend: string[] =
    payloads.length > 0
      ? payloads
      : (() => {
          usedSample = true;
          const base = siteUrl.replace(/\/$/, "");
          return [
            JSON.stringify({
              title: "Vocabulary reminder (test)",
              body: "Add IELTS topic words or save cards in Vocabulary notes — reminders send 2 words every 30 minutes.",
              url: `${base}/flashcards`,
              tag: `vocab-test-${Date.now()}`,
            }),
          ];
        })();

  let sent = 0;
  let failed = 0;
  for (const sub of subs) {
    for (const payload of toSend) {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint as string,
            keys: {
              p256dh: sub.p256dh as string,
              auth: sub.auth as string,
            },
          },
          payload,
          { TTL: 120, urgency: "normal" },
        );
        sent += 1;
      } catch (e: unknown) {
        failed += 1;
        const wpe = e as { statusCode?: number; body?: string };
        const errBody = typeof wpe.body === "string" ? wpe.body : undefined;
        if (shouldDropPushSubscription(wpe.statusCode, errBody)) {
          await removeDeadSubscription(db, sub.endpoint as string);
        }
      }
    }
  }

  return {
    sent,
    failed,
    skipped: "",
    usedSample,
    ieltsCount: ieltsWords.length,
    flashcardCount: userWords.length,
  };
}

