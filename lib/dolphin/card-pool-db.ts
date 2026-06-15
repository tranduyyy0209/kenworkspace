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
  isUsed: boolean;
  usedProfileId: string;
  usedProfileName: string;
  linkedProfiles: BankCardProfileLink[];
  createdAt: string;
};

const BANK_CARD_SELECT =
  "line, display_name, is_used, used_profile_id, used_profile_name, created_at";

function mapBankCardRow(raw: Record<string, unknown>): BankCardRow | null {
  const line = String(raw.line ?? "").trim();
  if (!line) return null;
  return {
    line,
    displayName: String(raw.display_name ?? ""),
    isUsed: Boolean(raw.is_used),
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
    .order("created_at", { ascending: true })
    .limit(limit));

  if (error && /used_profile/i.test(error.message)) {
    ({ data, error } = await db
      .from("dolphin_card_pool")
      .select("line, display_name, is_used, created_at")
      .order("created_at", { ascending: true })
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
    isUsed?: boolean;
    usedProfileId?: string | null;
    usedProfileName?: string | null;
  },
  db: SupabaseClient = supabaseForUserData(),
): Promise<BankCardRow | null> {
  const normalized = normalizeCardPoolLine(line);
  if (!normalized) return null;
  const body: Record<string, unknown> = {};
  if (patch.displayName !== undefined) body.display_name = patch.displayName.trim();
  if (patch.isUsed === false) {
    body.is_used = false;
    body.used_profile_id = null;
    body.used_profile_name = null;
  }
  else if (patch.isUsed === true) {
    body.is_used = true;
  }
  if (patch.usedProfileId !== undefined) {
    body.used_profile_id = patch.usedProfileId?.trim() || null;
  }
  if (patch.usedProfileName !== undefined) {
    body.used_profile_name = patch.usedProfileName?.trim() || null;
  }
  if (Object.keys(body).length === 0) return null;

  const { data, error } = await db
    .from("dolphin_card_pool")
    .update(body)
    .eq("line", normalized)
    .select(BANK_CARD_SELECT)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const mapped = mapBankCardRow(data as Record<string, unknown>);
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
  const rows = [...byLine.values()];
  if (rows.length === 0) return getCardPoolCount(db);

  const { error } = await db.from("dolphin_card_pool").upsert(rows, {
    onConflict: "line",
  });
  if (error) throw new Error(error.message);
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
  const { error } = await db.from("dolphin_card_pool").delete();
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
