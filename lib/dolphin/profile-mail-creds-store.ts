import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseForUserData } from "@/lib/supabase-server";
import type { GmailVerificationMode } from "@/lib/dolphin/parse-profile-login-creds";
import type { NotesMailProvider } from "@/lib/dolphin/types";

export type ProfileMailCredsRecord = {
  profileId: string;
  profileName?: string | null;
  provider: NotesMailProvider;
  email: string;
  password: string;
  mailReaderLine: string;
  gmailVerificationMode?: GmailVerificationMode | null;
  totpSecret?: string;
  recoveryEmail?: string;
};

export type StoredProfileMailCreds = ProfileMailCredsRecord & {
  updatedAt: string;
};

type DbRow = {
  profile_id: string;
  profile_name: string | null;
  provider: NotesMailProvider;
  email: string;
  password: string;
  mail_reader_line: string;
  gmail_verification_mode: GmailVerificationMode | null;
  totp_secret: string;
  recovery_email: string;
  updated_at: string;
};

function rowToRecord(row: DbRow): StoredProfileMailCreds {
  return {
    profileId: row.profile_id,
    profileName: row.profile_name,
    provider: row.provider,
    email: row.email,
    password: row.password,
    mailReaderLine: row.mail_reader_line,
    gmailVerificationMode: row.gmail_verification_mode,
    totpSecret: row.totp_secret,
    recoveryEmail: row.recovery_email,
    updatedAt: row.updated_at,
  };
}

export async function upsertProfileMailCreds(
  userId: string,
  creds: ProfileMailCredsRecord,
  db: SupabaseClient = supabaseForUserData(),
): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await db.from("dolphin_profile_mail_creds").upsert(
    {
      user_id: userId,
      profile_id: creds.profileId.trim(),
      profile_name: creds.profileName?.trim() || null,
      provider: creds.provider,
      email: creds.email.trim(),
      password: creds.password,
      mail_reader_line: creds.mailReaderLine.trim(),
      gmail_verification_mode: creds.gmailVerificationMode ?? null,
      totp_secret: creds.totpSecret?.trim() ?? "",
      recovery_email: creds.recoveryEmail?.trim() ?? "",
      updated_at: now,
    },
    { onConflict: "user_id,profile_id" },
  );
  if (error) {
    throw new Error(`Failed to save profile mail creds: ${error.message}`);
  }
}

export async function listProfileMailCreds(
  userId: string,
  db: SupabaseClient = supabaseForUserData(),
): Promise<StoredProfileMailCreds[]> {
  const { data, error } = await db
    .from("dolphin_profile_mail_creds")
    .select(
      "profile_id, profile_name, provider, email, password, mail_reader_line, gmail_verification_mode, totp_secret, recovery_email, updated_at",
    )
    .eq("user_id", userId)
    .order("updated_at", { ascending: false });

  if (error) {
    throw new Error(`Failed to list profile mail creds: ${error.message}`);
  }
  return (data ?? []).map((row) => rowToRecord(row as DbRow));
}

export async function getProfileMailCreds(
  userId: string,
  profileId: string,
  db: SupabaseClient = supabaseForUserData(),
): Promise<StoredProfileMailCreds | null> {
  const { data, error } = await db
    .from("dolphin_profile_mail_creds")
    .select(
      "profile_id, profile_name, provider, email, password, mail_reader_line, gmail_verification_mode, totp_secret, recovery_email, updated_at",
    )
    .eq("user_id", userId)
    .eq("profile_id", profileId.trim())
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load profile mail creds: ${error.message}`);
  }
  if (!data) return null;
  return rowToRecord(data as DbRow);
}

/** Shape expected by Preply login / profile-creds API. */
export function storedProfileMailCredsToLoginPayload(
  stored: StoredProfileMailCreds,
): {
  email: string;
  password: string;
  totp: string;
  mailProvider: NotesMailProvider;
  mailReaderLine: string;
  gmailVerificationMode?: GmailVerificationMode | null;
  recoveryEmail?: string;
} {
  let totp = stored.totpSecret?.trim() ?? "";
  if (
    stored.provider === "gmail" &&
    stored.gmailVerificationMode === "recovery_email"
  ) {
    totp = stored.recoveryEmail?.trim() || totp;
  }
  return {
    email: stored.email,
    password: stored.password,
    totp,
    mailProvider: stored.provider,
    mailReaderLine: stored.mailReaderLine,
    gmailVerificationMode: stored.gmailVerificationMode,
    ...(stored.recoveryEmail?.trim()
      ? { recoveryEmail: stored.recoveryEmail.trim() }
      : {}),
  };
}
