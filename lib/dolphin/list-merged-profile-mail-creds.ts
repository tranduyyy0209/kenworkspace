import { listAllDolphinProfilesWithNotes } from "@/lib/dolphin/dolphin-list-profiles-with-notes";
import {
  isDolphinBuffProfileName,
  isDolphinFarmProfileName,
  isDolphinTutorProfileName,
} from "@/lib/dolphin/dolphin-profile-role-hints";
import {
  inferGmailVerification,
  inferNotesMailProvider,
  normalizeProfileNotesContent,
  type GmailVerificationMode,
} from "@/lib/dolphin/parse-profile-login-creds";
import { listProfileMailCreds } from "@/lib/dolphin/profile-mail-creds-store";
import type { NotesMailProvider } from "@/lib/dolphin/types";

export type ProfileMailCredsListItem = {
  profileId: string;
  profileName: string | null;
  email: string;
  mailReaderLine: string;
  provider: NotesMailProvider;
  gmailVerificationMode: GmailVerificationMode | null;
  source: "supabase" | "notes";
};

function notesRowToListItem(
  profileId: string,
  profileName: string,
  notesContent: string,
): Omit<ProfileMailCredsListItem, "source"> | null {
  const normalized = normalizeProfileNotesContent(notesContent);
  if (!normalized) return null;

  const mail = inferNotesMailProvider(notesContent);
  const gmailVerify = inferGmailVerification(normalized.creds.totp);

  return {
    profileId,
    profileName: profileName.trim() || null,
    email: normalized.creds.email.trim(),
    mailReaderLine: mail.mailReaderLine ?? normalized.pipeLine,
    provider: mail.mailProvider,
    gmailVerificationMode: gmailVerify.mode,
  };
}

function shouldScanNotesForProfile(name: string, hasNotes: boolean): boolean {
  if (isDolphinFarmProfileName(name) || isDolphinTutorProfileName(name)) {
    return false;
  }
  if (isDolphinBuffProfileName(name)) return true;
  return hasNotes;
}

/** Supabase (Mail login saves) + Dolphin Notes on Buff / cred-bearing profiles. */
export async function listMergedProfileMailCreds(
  userId: string,
): Promise<ProfileMailCredsListItem[]> {
  const stored = await listProfileMailCreds(userId);
  const seenProfileIds = new Set(stored.map((s) => s.profileId));

  const items: ProfileMailCredsListItem[] = stored.map((s) => ({
    profileId: s.profileId,
    profileName: s.profileName ?? null,
    email: s.email,
    mailReaderLine: s.mailReaderLine,
    provider: s.provider,
    gmailVerificationMode: s.gmailVerificationMode ?? null,
    source: "supabase",
  }));

  try {
    const dolphinRows = await listAllDolphinProfilesWithNotes();
    for (const row of dolphinRows) {
      if (seenProfileIds.has(row.id)) continue;
      const notesContent = row.notesContent?.trim() ?? "";
      if (
        !shouldScanNotesForProfile(row.name, Boolean(notesContent)) ||
        !notesContent
      ) {
        continue;
      }

      const parsed = notesRowToListItem(row.id, row.name, notesContent);
      if (!parsed) continue;

      seenProfileIds.add(row.id);
      items.push({ ...parsed, source: "notes" });
    }
  } catch (err) {
    console.warn(
      "[profile-mail-creds] Dolphin Notes scan failed:",
      err instanceof Error ? err.message : err,
    );
  }

  return items;
}
