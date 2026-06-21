import type { SupabaseClient } from "@supabase/supabase-js";
import { listProfilePaymentCards } from "@/lib/dolphin/profile-payment-card-store";
import { supabaseForUserData } from "@/lib/supabase-server";

export function normalizeCardPoolLine(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export type BankCardProfileLink = {
  profileId: string;
  profileName: string | null;
};

export type BankCardRow = {
  line: string;
  displayName: string;
  isUsedBook1: boolean;
  isUsedBook2: boolean;
  usedProfileId: string;
  usedProfileName: string;
  linkedProfiles: BankCardProfileLink[];
  createdAt: string;
};

const BANK_CARD_SELECT =
  "line, display_name, is_used, is_used_book_1, is_used_book_2, used_profile_id, used_profile_name, created_at";

function mapBankCardRow(raw: Record<string, unknown>): BankCardRow | null {
  const line = String(raw.line ?? "").trim();
  if (!line) return null;
  const legacyUsed = Boolean(raw.is_used);
  const book1Raw = raw.is_used_book_1;
  const book2Raw = raw.is_used_book_2;
  return {
    line,
    displayName: String(raw.display_name ?? ""),
    isUsedBook1:
      book1Raw === undefined || book1Raw === null
        ? legacyUsed
        : Boolean(book1Raw),
    isUsedBook2:
      book2Raw === undefined || book2Raw === null ? false : Boolean(book2Raw),
    usedProfileId: String(raw.used_profile_id ?? ""),
    usedProfileName: String(raw.used_profile_name ?? ""),
    linkedProfiles: Array.isArray(raw.linkedProfiles)
      ? (raw.linkedProfiles as BankCardProfileLink[])
      : [],
    createdAt: String(raw.created_at ?? ""),
  };
}

export async function enrichBankCardsWithProfileLinks(
  cards: BankCardRow[],
  db: SupabaseClient = supabaseForUserData(),
): Promise<BankCardRow[]> {
  let profileCards: Awaited<ReturnType<typeof listProfilePaymentCards>> = [];
  try {
    profileCards = await listProfilePaymentCards(db);
  }
  catch {
    return cards;
  }

  const byLine = new Map<string, BankCardProfileLink[]>();
  for (const pc of profileCards) {
    const key = normalizeCardPoolLine(pc.cardLine);
    if (!key) continue;
    const bucket = byLine.get(key) ?? [];
    bucket.push({
      profileId: pc.profileId,
      profileName: pc.profileName ?? null,
    });
    byLine.set(key, bucket);
  }

  return cards.map((card) => ({
    ...card,
    linkedProfiles: byLine.get(normalizeCardPoolLine(card.line)) ?? [],
  }));
}

export async function listBankCards(
  limit = 200,
  db: SupabaseClient = supabaseForUserData(),
): Promise<BankCardRow[]> {
  let data: Record<string, unknown>[] | null = null;
  let error: { message: string } | null = null;

  ({ data, error } = await db
    .from("dolphin_card_pool")
    .select(BANK_CARD_SELECT)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true })
    .order("line", { ascending: true })
    .limit(limit));

  if (error && /sort_order/i.test(error.message)) {
    ({ data, error } = await db
      .from("dolphin_card_pool")
      .select(BANK_CARD_SELECT)
      .order("created_at", { ascending: true })
      .order("line", { ascending: true })
      .limit(limit));
  }

  if (error && /is_used_book/i.test(error.message)) {
    ({ data, error } = await db
      .from("dolphin_card_pool")
      .select("line, display_name, is_used, used_profile_id, used_profile_name, created_at")
      .order("created_at", { ascending: true })
      .order("line", { ascending: true })
      .limit(limit));
  }

  if (error && /used_profile/i.test(error.message)) {
    ({ data, error } = await db
      .from("dolphin_card_pool")
      .select("line, display_name, is_used, created_at")
      .order("created_at", { ascending: true })
      .order("line", { ascending: true })
      .limit(limit));
  }

  if (error) throw new Error(error.message);
  const rows = (data ?? [])
    .map((r) => mapBankCardRow(r as Record<string, unknown>))
    .filter((r): r is BankCardRow => r !== null);
  return enrichBankCardsWithProfileLinks(rows, db);
}

export async function updateBankCard(
  line: string,
  patch: {
    displayName?: string;
    isUsedBook1?: boolean;
    isUsedBook2?: boolean;
    usedProfileId?: string | null;
    usedProfileName?: string | null;
  },
  db: SupabaseClient = supabaseForUserData(),
): Promise<BankCardRow | null> {
  const normalized = normalizeCardPoolLine(line);
  if (!normalized) return null;
  const body: Record<string, unknown> = {};
  if (patch.displayName !== undefined) body.display_name = patch.displayName.trim();

  const touchesBookFlags =
    patch.isUsedBook1 !== undefined || patch.isUsedBook2 !== undefined;

  if (touchesBookFlags) {
    const { data: cur, error: readErr } = await db
      .from("dolphin_card_pool")
      .select("is_used, is_used_book_1, is_used_book_2")
      .eq("line", normalized)
      .maybeSingle();
    if (readErr && !/is_used_book/i.test(readErr.message)) {
      throw new Error(readErr.message);
    }
    const curRow = (cur ?? {}) as Record<string, unknown>;
    const legacyUsed = Boolean(curRow.is_used);
    const curBook1 =
      curRow.is_used_book_1 === undefined || curRow.is_used_book_1 === null
        ? legacyUsed
        : Boolean(curRow.is_used_book_1);
    const curBook2 =
      curRow.is_used_book_2 === undefined || curRow.is_used_book_2 === null
        ? false
        : Boolean(curRow.is_used_book_2);
    const nextBook1 = patch.isUsedBook1 ?? curBook1;
    const nextBook2 = patch.isUsedBook2 ?? curBook2;

    if (patch.isUsedBook1 !== undefined) body.is_used_book_1 = patch.isUsedBook1;
    if (patch.isUsedBook2 !== undefined) body.is_used_book_2 = patch.isUsedBook2;
    body.is_used = nextBook1 || nextBook2;

    if (!nextBook1 && !nextBook2) {
      body.used_profile_id = null;
      body.used_profile_name = null;
    }
  }

  if (patch.usedProfileId !== undefined) {
    body.used_profile_id = patch.usedProfileId?.trim() || null;
  }
  if (patch.usedProfileName !== undefined) {
    body.used_profile_name = patch.usedProfileName?.trim() || null;
  }
  if (Object.keys(body).length === 0) return null;

  let data: Record<string, unknown> | null = null;
  let error: { message: string } | null = null;

  ({ data, error } = await db
    .from("dolphin_card_pool")
    .update(body)
    .eq("line", normalized)
    .select(BANK_CARD_SELECT)
    .maybeSingle());

  if (error && /is_used_book/i.test(error.message) && touchesBookFlags) {
    const legacyBody: Record<string, unknown> = { ...body };
    delete legacyBody.is_used_book_1;
    delete legacyBody.is_used_book_2;
    if (patch.isUsedBook1 !== undefined || patch.isUsedBook2 !== undefined) {
      const b1 = patch.isUsedBook1 ?? false;
      const b2 = patch.isUsedBook2 ?? false;
      legacyBody.is_used = b1 || b2;
    }
    ({ data, error } = await db
      .from("dolphin_card_pool")
      .update(legacyBody)
      .eq("line", normalized)
      .select("line, display_name, is_used, used_profile_id, used_profile_name, created_at")
      .maybeSingle());
  }

  if (error) throw new Error(error.message);
  if (!data) return null;
  const mapped = mapBankCardRow(data);
  if (!mapped) return null;
  const [enriched] = await enrichBankCardsWithProfileLinks([mapped], db);
  return enriched ?? mapped;
}

export async function addBankCards(
  entries: { line: string; displayName?: string }[],
  db: SupabaseClient = supabaseForUserData(),
): Promise<number> {
  const byLine = new Map<string, { line: string; display_name: string }>();
  for (const raw of entries) {
    const line = normalizeCardPoolLine(raw.line);
    if (!line) continue;
    byLine.set(line, {
      line,
      display_name: (raw.displayName ?? "").trim(),
    });
  }
  const pending = [...byLine.values()];
  if (pending.length === 0) return getCardPoolCount(db);

  const { data: existingRows, error: readErr } = await db
    .from("dolphin_card_pool")
    .select("line, sort_order");
  if (readErr && !/sort_order/i.test(readErr.message)) {
    throw new Error(readErr.message);
  }

  const existingLines = new Set(
    (existingRows ?? []).map((r) => String((r as { line: unknown }).line ?? "")),
  );
  let maxSort = 0;
  for (const row of existingRows ?? []) {
    const n = Number((row as { sort_order?: unknown }).sort_order);
    if (Number.isFinite(n) && n > maxSort) maxSort = n;
  }

  const hasSortOrder = !readErr;
  const toInsert: Array<Record<string, unknown>> = [];
  const toRename: Array<{ line: string; display_name: string }> = [];

  for (const row of pending) {
    if (existingLines.has(row.line)) {
      if (row.display_name) toRename.push(row);
      continue;
    }
    maxSort += 1;
    toInsert.push(
      hasSortOrder
        ? { ...row, sort_order: maxSort }
        : row,
    );
  }

  if (toInsert.length > 0) {
    const { error } = await db.from("dolphin_card_pool").insert(toInsert);
    if (error) throw new Error(error.message);
  }

  for (const row of toRename) {
    const { error } = await db
      .from("dolphin_card_pool")
      .update({ display_name: row.display_name })
      .eq("line", row.line);
    if (error) throw new Error(error.message);
  }

  return getCardPoolCount(db);
}

export async function getCardPoolCount(
  db: SupabaseClient = supabaseForUserData(),
): Promise<number> {
  const { count, error } = await db
    .from("dolphin_card_pool")
    .select("line", { count: "exact", head: true });
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function listCardPoolLines(
  limit = 200,
  db: SupabaseClient = supabaseForUserData(),
): Promise<string[]> {
  const { data, error } = await db
    .from("dolphin_card_pool")
    .select("line")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? [])
    .map((r) => String((r as { line: unknown }).line ?? ""))
    .filter(Boolean);
}

export async function clearCardPool(
  db: SupabaseClient = supabaseForUserData(),
): Promise<void> {
  // PostgREST rejects bare `.delete()` — require a filter (matches all real rows; line is PK).
  const { error } = await db
    .from("dolphin_card_pool")
    .delete()
    .neq("line", "");
  if (error) throw new Error(error.message);
}

export async function addCardPoolLines(
  lines: string[],
  db: SupabaseClient = supabaseForUserData(),
): Promise<number> {
  return addBankCards(
    lines.map((line) => ({ line })),
    db,
  );
}

export async function removeCardPoolLine(
  line: string,
  db: SupabaseClient = supabaseForUserData(),
): Promise<number> {
  const normalized = normalizeCardPoolLine(line);
  if (!normalized) return getCardPoolCount(db);

  const { error } = await db
    .from("dolphin_card_pool")
    .delete()
    .eq("line", normalized);
  if (error) throw new Error(error.message);
  return getCardPoolCount(db);
}

/** Pick one random line; card stays in pool until explicitly removed. */
export async function drawCardPoolLine(
  db: SupabaseClient = supabaseForUserData(),
): Promise<{ line: string | null; count: number }> {
  const { data, error } = await db
    .from("dolphin_card_pool")
    .select("line")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) throw new Error(error.message);

  const lines = (data ?? [])
    .map((r) => String((r as { line: unknown }).line ?? ""))
    .filter(Boolean);
  if (lines.length === 0) {
    return { line: null, count: 0 };
  }

  const picked = lines[Math.floor(Math.random() * lines.length)]!;
  return { line: picked, count: lines.length };
}
