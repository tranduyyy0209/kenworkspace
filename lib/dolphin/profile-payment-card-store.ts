import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseForUserData } from "@/lib/supabase-server";

export type ProfilePaymentCardRecord = {
  profileId: string;
  profileName?: string | null;
  cardNumber: string;
  cardExpiryDate: string;
  cardCvv: string;
};

export type StoredProfilePaymentCard = ProfilePaymentCardRecord & {
  cardLine: string;
  updatedAt: string;
};

type DbRow = {
  profile_id: string;
  profile_name: string | null;
  card_number: string;
  card_expiry_date: string;
  card_cvv: string;
  card_line: string;
  updated_at: string;
};

export function formatProfilePaymentCardLine(
  card: Pick<ProfilePaymentCardRecord, "cardNumber" | "cardExpiryDate" | "cardCvv">,
): string {
  return `${card.cardNumber.trim()}|${card.cardExpiryDate.trim()}|${card.cardCvv.trim()}`;
}

function rowToRecord(row: DbRow): StoredProfilePaymentCard {
  return {
    profileId: row.profile_id,
    profileName: row.profile_name,
    cardNumber: row.card_number,
    cardExpiryDate: row.card_expiry_date,
    cardCvv: row.card_cvv,
    cardLine: row.card_line,
    updatedAt: row.updated_at,
  };
}

/** Shared workspace card per Dolphin profile (all Preply tool accounts). */
export async function upsertProfilePaymentCard(
  card: ProfilePaymentCardRecord,
  db: SupabaseClient = supabaseForUserData(),
): Promise<void> {
  const cardNumber = card.cardNumber.trim();
  const cardExpiryDate = card.cardExpiryDate.trim();
  const cardCvv = card.cardCvv.trim();
  const cardLine = formatProfilePaymentCardLine({
    cardNumber,
    cardExpiryDate,
    cardCvv,
  });
  const now = new Date().toISOString();

  const { error } = await db.from("dolphin_profile_payment_card").upsert(
    {
      profile_id: card.profileId.trim(),
      profile_name: card.profileName?.trim() || null,
      card_number: cardNumber,
      card_expiry_date: cardExpiryDate,
      card_cvv: cardCvv,
      card_line: cardLine,
      updated_at: now,
    },
    { onConflict: "profile_id" },
  );
  if (error) {
    throw new Error(`Failed to save profile payment card: ${error.message}`);
  }
}

export async function listProfilePaymentCards(
  db: SupabaseClient = supabaseForUserData(),
): Promise<StoredProfilePaymentCard[]> {
  const { data, error } = await db
    .from("dolphin_profile_payment_card")
    .select(
      "profile_id, profile_name, card_number, card_expiry_date, card_cvv, card_line, updated_at",
    )
    .order("updated_at", { ascending: false });

  if (error) {
    throw new Error(`Failed to list profile payment cards: ${error.message}`);
  }
  return (data ?? []).map((row) => rowToRecord(row as DbRow));
}

export async function getProfilePaymentCard(
  profileId: string,
  db: SupabaseClient = supabaseForUserData(),
): Promise<StoredProfilePaymentCard | null> {
  const { data, error } = await db
    .from("dolphin_profile_payment_card")
    .select(
      "profile_id, profile_name, card_number, card_expiry_date, card_cvv, card_line, updated_at",
    )
    .eq("profile_id", profileId.trim())
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load profile payment card: ${error.message}`);
  }
  if (!data) return null;
  return rowToRecord(data as DbRow);
}
