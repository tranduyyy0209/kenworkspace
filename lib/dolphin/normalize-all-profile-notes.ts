import {
  extractDolphinProfileNotes,
  fetchDolphinBrowserProfile,
  patchDolphinBrowserProfileNotes,
} from "@/lib/dolphin/dolphin-cloud-profile-notes";
import { listAllDolphinBrowserProfiles } from "@/lib/dolphin/list-all-dolphin-browser-profiles";
import {
  decodeDolphinNotesRaw,
  normalizeProfileNotesContent,
} from "@/lib/dolphin/parse-profile-login-creds";

export type NormalizeProfileNotesRow = {
  profileId: string;
  name: string;
  status: "updated" | "skipped" | "no_creds" | "error";
  before?: string;
  after?: string;
  reason?: string;
};

export type NormalizeAllProfileNotesSummary = {
  total: number;
  updated: number;
  skipped: number;
  noCreds: number;
  errors: number;
};

function notesAlreadyCanonical(raw: string, pipeLine: string): boolean {
  const trimmed = raw.trim();
  if (trimmed === pipeLine) return true;
  const decoded = decodeDolphinNotesRaw(trimmed);
  return decoded === pipeLine;
}

export async function normalizeAllDolphinProfileNotes(opts?: {
  dryRun?: boolean;
  profileIds?: string[];
  maxPages?: number;
}): Promise<{
  results: NormalizeProfileNotesRow[];
  summary: NormalizeAllProfileNotesSummary;
}> {
  const dryRun = opts?.dryRun ?? false;
  const filter = opts?.profileIds?.map((id) => id.trim()).filter(Boolean);
  const filterSet = filter && filter.length > 0 ? new Set(filter) : null;

  const profiles = await listAllDolphinBrowserProfiles({
    maxPages: opts?.maxPages,
  });
  const targets = filterSet
    ? profiles.filter((p) => filterSet.has(p.id))
    : profiles;

  const results: NormalizeProfileNotesRow[] = [];

  for (const profile of targets) {
    try {
      const json = await fetchDolphinBrowserProfile(profile.id);
      const notesMeta = extractDolphinProfileNotes(json);
      if (!notesMeta?.content.trim()) {
        results.push({
          profileId: profile.id,
          name: profile.name,
          status: "no_creds",
          reason: "Empty Notes",
        });
        continue;
      }

      const normalized = normalizeProfileNotesContent(notesMeta.content);
      if (!normalized) {
        results.push({
          profileId: profile.id,
          name: profile.name,
          status: "no_creds",
          before: notesMeta.content.slice(0, 120),
          reason: "Could not parse email/password",
        });
        continue;
      }

      if (notesAlreadyCanonical(notesMeta.content, normalized.pipeLine)) {
        results.push({
          profileId: profile.id,
          name: profile.name,
          status: "skipped",
          before: notesMeta.content,
          after: normalized.pipeLine,
        });
        continue;
      }

      if (!dryRun) {
        await patchDolphinBrowserProfileNotes(profile.id, {
          content: normalized.pipeLine,
          color: notesMeta.color,
          style: notesMeta.style,
        });
      }

      results.push({
        profileId: profile.id,
        name: profile.name,
        status: "updated",
        before: notesMeta.content,
        after: normalized.pipeLine,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const apiError = /fetch failed \(HTTP \d+\)/i.test(msg);
      results.push({
        profileId: profile.id,
        name: profile.name,
        status: "error",
        reason: apiError
          ? `${msg} (Dolphin API — not a Notes format issue; open Anty app or retry later)`
          : msg,
      });
    }
  }

  const summary: NormalizeAllProfileNotesSummary = {
    total: results.length,
    updated: results.filter((r) => r.status === "updated").length,
    skipped: results.filter((r) => r.status === "skipped").length,
    noCreds: results.filter((r) => r.status === "no_creds").length,
    errors: results.filter((r) => r.status === "error").length,
  };

  return { results, summary };
}
