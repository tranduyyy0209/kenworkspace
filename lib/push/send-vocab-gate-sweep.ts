import type { SupabaseClient } from "@supabase/supabase-js";
import { flashcardWordWithoutGloss } from "@/lib/flashcard-display";
import {
  fetchVocabNextSendAt,
  fetchVocabPushGates,
  insertVocabPushGate,
  isMissingVocabPushGateTable,
  markVocabGateRetrySent,
  type VocabPushGateRow,
} from "@/lib/push/vocab-push-gate-db";
import {
  isVocabPushQuietNow,
  VOCAB_RETRY_DELAY_MS,
} from "@/lib/push/vocab-push-schedule";
import { plainTextFromMaybeHtml } from "@/lib/vocab-gate-challenge";
import type { VocabItem } from "@/lib/push/send-vocab-reminder";
import {
  buildSequentialVocabQueue,
  clampPushBody,
  fetchVocabPushOffsets,
  fifteenMinuteBucket,
  formatVocabPushTitle,
  loadAllIeltsTopicVocab,
  loadUserFlashcardVocabByUserId,
  normalizeWordKey,
  tryLogVocabSent,
} from "@/lib/push/send-vocab-reminder";
import { shouldDropPushSubscription } from "@/lib/push/should-drop-push-subscription";
import {
  ensureWebPushConfigured,
  isWebPushConfigured,
  webpush,
} from "@/lib/push/web-push-config";

async function removeDeadSubscription(db: SupabaseClient, endpoint: string) {
  await db.from("push_subscriptions").delete().eq("endpoint", endpoint);
}

function pickWordAtCursor(queue: VocabItem[], cursor: number): VocabItem | null {
  if (queue.length === 0) return null;
  return queue[cursor % queue.length]!;
}

function gateDeepLink(siteUrl: string, item: VocabItem): string {
  const base = siteUrl.replace(/\/$/, "");
  const params = new URLSearchParams({ vocabGate: "1" });
  if (item.flashcardId) params.set("cardId", item.flashcardId);
  else params.set("wordKey", normalizeWordKey(item.word));
  return `${base}/flashcards?${params.toString()}`;
}

function buildGatePayload(
  item: VocabItem,
  siteUrl: string,
  opts: { isRetry: boolean; tag: string },
): string {
  const lemma = flashcardWordWithoutGloss(item.word);
  const title = formatVocabPushTitle(item.word, item.partOfSpeech, item.ipa);
  const body = opts.isRetry
    ? `Reminder: use “${lemma}” in your own English sentence, then check in the app.`
    : `Write a sentence with “${lemma}”, then tap Check in the app.`;
  return JSON.stringify({
    title,
    body: clampPushBody(body),
    url: gateDeepLink(siteUrl, item),
    tag: opts.tag,
  });
}

function gateRowToVocabItem(row: VocabPushGateRow): VocabItem {
  return {
    word: row.word,
    explanation: row.definition,
    definition: row.definition,
    example: row.example,
    partOfSpeech: row.part_of_speech ?? undefined,
    ipa: row.ipa ?? undefined,
    flashcardId: row.flashcard_id ?? undefined,
    pushOpenFlashcards: row.source === "flashcard",
  };
}

function vocabItemToGateInsert(
  userId: string,
  item: VocabItem,
): Parameters<typeof insertVocabPushGate>[1] {
  const def = plainTextFromMaybeHtml(
    (typeof item.explanation === "string" ? item.explanation : "") ||
      (typeof item.definition === "string" ? item.definition : "") ||
      "",
  );
  return {
    user_id: userId,
    word_key: normalizeWordKey(item.word),
    flashcard_id: item.flashcardId ?? null,
    word: item.word,
    definition: def,
    example: plainTextFromMaybeHtml(
      typeof item.example === "string" ? item.example : "",
    ),
    part_of_speech: item.partOfSpeech ?? null,
    ipa: item.ipa ?? null,
    source: item.flashcardId ? "flashcard" : "ielts",
  };
}

async function sendPayloadsToUser(
  db: SupabaseClient,
  userSubs: { endpoint: string; p256dh: string; auth: string }[],
  payload: string,
): Promise<{ sent: number; errors: number }> {
  let sent = 0;
  let errors = 0;
  for (const sub of userSubs) {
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
  return { sent, errors };
}

export async function runVocabGateReminderSweep(
  db: SupabaseClient,
  siteUrl: string,
  subsByUser: Map<string, { endpoint: string; p256dh: string; auth: string }[]>,
): Promise<{ sent: number; errors: number; skipped: string }> {
  if (isVocabPushQuietNow()) {
    return { sent: 0, errors: 0, skipped: "vocab quiet hours" };
  }

  const subscribedUserIds = [...subsByUser.keys()];
  let gates: Map<string, VocabPushGateRow>;
  try {
    gates = await fetchVocabPushGates(db, subscribedUserIds);
  } catch (e) {
    if (isMissingVocabPushGateTable(e)) {
      return {
        sent: 0,
        errors: 0,
        skipped: "vocab_push_gate table missing — apply scripts/sql/vocab_push_gate.sql",
      };
    }
    throw e;
  }

  const ieltsWords = await loadAllIeltsTopicVocab(db);
  const flashByUser = await loadUserFlashcardVocabByUserId(db, subscribedUserIds);
  const vocabOffsets = await fetchVocabPushOffsets(db, subscribedUserIds);
  const nextSendAt = await fetchVocabNextSendAt(db, subscribedUserIds);

  const anyUserCards = [...flashByUser.values()].some((a) => a.length > 0);
  if (ieltsWords.length === 0 && !anyUserCards) {
    return { sent: 0, errors: 0, skipped: "no vocab items" };
  }

  const bucket = fifteenMinuteBucket();
  const now = Date.now();
  let sent = 0;
  let errors = 0;

  for (const [userId, userSubs] of subsByUser) {
    const gate = gates.get(userId);
    const userWords = flashByUser.get(userId) ?? [];
    const queue = buildSequentialVocabQueue(userWords, ieltsWords);

    if (gate) {
      const item = gateRowToVocabItem(gate);
      const pushedAt = new Date(gate.first_pushed_at).getTime();
      const retryDue = !gate.retry_sent && now >= pushedAt + VOCAB_RETRY_DELAY_MS;
      if (!retryDue) continue;

      const dedupeKind = `vocab_gate_retry_${gate.word_key}`;
      const shouldSend = await tryLogVocabSent(db, userId, dedupeKind);
      if (!shouldSend) {
        await markVocabGateRetrySent(db, userId);
        continue;
      }

      const payload = buildGatePayload(item, siteUrl, {
        isRetry: true,
        tag: `vocab-gate-retry-${gate.word_key}`,
      });
      const r = await sendPayloadsToUser(db, userSubs, payload);
      sent += r.sent;
      errors += r.errors;
      await markVocabGateRetrySent(db, userId);
      continue;
    }

    const due = nextSendAt.get(userId);
    if (due && due.getTime() > now) continue;

    const cursor = vocabOffsets.get(userId) ?? 0;
    const item = pickWordAtCursor(queue, cursor);
    if (!item) continue;

    const shouldSend = await tryLogVocabSent(db, userId, `vocab_gate_${bucket}`);
    if (!shouldSend) continue;

    const payload = buildGatePayload(item, siteUrl, {
      isRetry: false,
      tag: `vocab-gate-${bucket}`,
    });
    const r = await sendPayloadsToUser(db, userSubs, payload);
    sent += r.sent;
    errors += r.errors;

    await insertVocabPushGate(db, vocabItemToGateInsert(userId, item));
  }

  return { sent, errors, skipped: "" };
}

/** Cron entry: load all push subscriptions then run the vocab-gate sweep. */
export async function runVocabGateReminderSweepForAllUsers(
  db: SupabaseClient,
  siteUrl: string,
): Promise<{ sent: number; errors: number; skipped: string }> {
  try {
    if (!isWebPushConfigured()) {
      return { sent: 0, errors: 0, skipped: "web-push not configured" };
    }
    ensureWebPushConfigured();

    const { data: subs, error: subErr } = await db
      .from("push_subscriptions")
      .select("user_id,endpoint,p256dh,auth");
    if (subErr) throw subErr;
    if (!subs?.length) {
      return { sent: 0, errors: 0, skipped: "no push subscriptions" };
    }

    const subsByUser = new Map<
      string,
      { endpoint: string; p256dh: string; auth: string }[]
    >();
    for (const s of subs) {
      const uid = s.user_id as string;
      if (!subsByUser.has(uid)) subsByUser.set(uid, []);
      subsByUser.get(uid)!.push({
        endpoint: s.endpoint as string,
        p256dh: s.p256dh as string,
        auth: s.auth as string,
      });
    }

    return await runVocabGateReminderSweep(db, siteUrl, subsByUser);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("runVocabGateReminderSweepForAllUsers", e);
    return { sent: 0, errors: 0, skipped: `error: ${msg}` };
  }
}
