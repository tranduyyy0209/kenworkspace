import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchVocabDailyProgress } from "@/lib/push/vocab-daily-goal";
import { flashcardWordWithoutGloss } from "@/lib/flashcard-display";
import {
  fetchVocabNextSendAt,
  fetchVocabPushGates,
  insertVocabPushGate,
  isMissingVocabPushGateTable,
  markVocabGateRetrySent,
  pruneStaleVocabPushGates,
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
import { fetchVocabReviews } from "@/lib/push/vocab-word-reviews";
import { pickVocabWord } from "@/lib/push/vocab-word-schedule";
import { shouldDropPushSubscription } from "@/lib/push/should-drop-push-subscription";
import {
  ensureWebPushConfigured,
  isWebPushConfigured,
  webpush,
} from "@/lib/push/web-push-config";

async function removeDeadSubscription(db: SupabaseClient, endpoint: string) {
  await db.from("push_subscriptions").delete().eq("endpoint", endpoint);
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

async function runVocabGateReminderSweep(
  db: SupabaseClient,
  siteUrl: string,
  subsByUser: Map<string, { endpoint: string; p256dh: string; auth: string }[]>,
): Promise<{
  sent: number;
  errors: number;
  skipped: string;
  pruned?: number;
  pendingReminders?: number;
  newGates?: number;
}> {
  if (isVocabPushQuietNow()) {
    return { sent: 0, errors: 0, skipped: "vocab quiet hours" };
  }

  const subscribedUserIds = [...subsByUser.keys()];
  // The small lookups at once (they used to run one after another).
  const [pruned, gatesResult, vocabOffsets, nextSendAt] = await Promise.all([
    pruneStaleVocabPushGates(db, { subscribedUserIds: new Set(subscribedUserIds) }),
    fetchVocabPushGates(db, subscribedUserIds).then(
      (g) => ({ ok: true as const, g }),
      (e: unknown) => ({ ok: false as const, e }),
    ),
    fetchVocabPushOffsets(db, subscribedUserIds),
    fetchVocabNextSendAt(db, subscribedUserIds),
  ]);
  if (!gatesResult.ok) {
    if (isMissingVocabPushGateTable(gatesResult.e)) {
      return {
        sent: 0,
        errors: 0,
        skipped: "vocab_push_gate table missing — apply scripts/sql/vocab_push_gate.sql",
        pruned,
      };
    }
    throw gatesResult.e;
  }
  const gates: Map<string, VocabPushGateRow> = gatesResult.g;

  // The word lists (the slow part) only when someone is due a new word: a
  // user with a word still pending, or whose next word is not due yet, needs none.
  const nowMs = Date.now();
  // Today's goal met → no word pushes until tomorrow (checked once per user, up front).
  const goalMet = new Set<string>();
  const doneToday = new Map<string, number>();
  await Promise.all(
    subscribedUserIds.map(async (id) => {
      const progress = await fetchVocabDailyProgress(db, id);
      doneToday.set(id, progress.count);
      if (progress.met) goalMet.add(id);
    }),
  );
  const needsNewWord = subscribedUserIds.filter((id) => {
    if (goalMet.has(id) || gates.has(id)) return false;
    const due = nextSendAt.get(id);
    return !due || due.getTime() <= nowMs;
  });
  let ieltsWords: Awaited<ReturnType<typeof loadAllIeltsTopicVocab>> = [];
  let flashByUser: Awaited<ReturnType<typeof loadUserFlashcardVocabByUserId>> = new Map();
  if (needsNewWord.length) {
    [ieltsWords, flashByUser] = await Promise.all([
      loadAllIeltsTopicVocab(db),
      loadUserFlashcardVocabByUserId(db, needsNewWord),
    ]);
    const anyUserCards = [...flashByUser.values()].some((a) => a.length > 0);
    if (ieltsWords.length === 0 && !anyUserCards && gates.size === 0) {
      return { sent: 0, errors: 0, skipped: "no vocab items", pruned };
    }
  }

  const bucket = fifteenMinuteBucket();
  const now = Date.now();
  let sent = 0;
  let errors = 0;
  let pendingReminders = 0;
  let newGates = 0;

  for (const [userId, userSubs] of subsByUser) {
    // Finished today's Check words goal → no more word pushes until tomorrow.
    if (goalMet.has(userId)) continue;
    const gate = gates.get(userId);

    if (gate) {
      const item = gateRowToVocabItem(gate);
      const pushedAt = new Date(gate.first_pushed_at).getTime();
      const pendingBucket = fifteenMinuteBucket();
      const shouldSend = await tryLogVocabSent(
        db,
        userId,
        `gate_pending_${pendingBucket}`,
      );
      if (!shouldSend) continue;

      const isRetry = now >= pushedAt + VOCAB_RETRY_DELAY_MS;
      const payload = buildGatePayload(item, siteUrl, {
        isRetry,
        tag: `vocab-gate-pending-${pendingBucket}`,
      });
      const r = await sendPayloadsToUser(db, userSubs, payload);
      sent += r.sent;
      errors += r.errors;
      pendingReminders += 1;
      if (isRetry && !gate.retry_sent) {
        await markVocabGateRetrySent(db, userId);
      }
      continue;
    }

    const due = nextSendAt.get(userId);
    if (due && due.getTime() > now) continue;

    const queue = buildSequentialVocabQueue(flashByUser.get(userId) ?? [], ieltsWords);
    const cursor = vocabOffsets.get(userId) ?? 0;
    const reviews = await fetchVocabReviews(db, userId);
    const item = pickVocabWord(queue, cursor, reviews, normalizeWordKey, now, doneToday.get(userId) ?? 0);
    if (!item) continue;

    const shouldSend = await tryLogVocabSent(db, userId, `gate_new_${bucket}`);
    if (!shouldSend) continue;

    const payload = buildGatePayload(item, siteUrl, {
      isRetry: false,
      tag: `vocab-gate-${bucket}`,
    });
    const r = await sendPayloadsToUser(db, userSubs, payload);
    sent += r.sent;
    errors += r.errors;

    await insertVocabPushGate(db, vocabItemToGateInsert(userId, item));
    newGates += 1;
  }

  return { sent, errors, skipped: "", pruned, pendingReminders, newGates };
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
