"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_NAME_PREFIX,
  DEFAULT_START_INDEX,
} from "@/lib/dolphin/constants";
import { useDolphin } from "@/lib/dolphin/context";
import type { BulkCreateFormValues, ProfilePair } from "@/lib/dolphin/types";
import { FormFields } from "@/components/dolphin/form-fields";
import { RunControls } from "@/components/dolphin/run-controls";
import { DOLPHIN_TOOL_STACK_CLASS } from "@/components/dolphin/shared/field";
import type { DolphinProfileOption } from "@/components/dolphin/dolphin-profile-id-select";
import { authFetch } from "@/lib/auth-context";
import { normalizePreplyReferralLink } from "@/lib/dolphin/parsers";

const INITIAL_FORM: BulkCreateFormValues = {
  useExistingProfiles: true,
  namePrefix: DEFAULT_NAME_PREFIX,
  startIndex: DEFAULT_START_INDEX,
  tag: "",
  proxiesText: "",
  profileNamesText: "",
  notesText: "",
  notesMailProvider: "gmail",
  profileGeoRegion: "vn",
  preplyRefLinksText: "",
  selectedTutorProfileId: "",
  lessonStartInput: "",
  selectedFarmProfileId: "",
  studentProfileId: "",
  studentCatalogSendInput: "",
  studentSendInput: "",
  cardNumber: "",
  cardExpiryDate: "",
  cardCvv: "",
  bookSecondTrialFromCatalog: false,
};

function firstNonEmptyLine(text: string): string {
  return text.split(/\r?\n/).map((s) => s.trim()).find(Boolean) ?? "";
}

async function loadDraftFromServer(): Promise<Partial<BulkCreateFormValues> | null> {
  const res = await authFetch("/api/dolphin/bulk-create-draft");
  const json = (await res.json().catch(() => null)) as
    | { ok: true; draft: Partial<BulkCreateFormValues> | null }
    | { ok: false; reason: string }
    | null;
  if (!res.ok || !json?.ok) return null;
  return json.draft ?? null;
}

async function saveDraftToServer(values: BulkCreateFormValues): Promise<void> {
  await authFetch("/api/dolphin/bulk-create-draft", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(values),
  }).catch(() => {});
}

export type BulkRunState = {
  pairs: ProfilePair[];
  values: BulkCreateFormValues;
  canRun: boolean;
  preflightError: string | null;
};

export function BulkCreateForm({
  onSubjectChange,
  onValuesChange,
  onBulkRunState,
  dolphinProfiles,
  profilesLoading = false,
}: {
  onSubjectChange?: (subject: string | undefined) => void;
  onValuesChange?: (values: BulkCreateFormValues) => void;
  onBulkRunState?: (s: BulkRunState) => void;
  dolphinProfiles?: DolphinProfileOption[] | null;
  profilesLoading?: boolean;
} = {}) {
  const [values, setValues] = useState<BulkCreateFormValues>(INITIAL_FORM);
  const hydratedRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const credsLoadedForRef = useRef<string | null>(null);
  const { state } = useDolphin();

  useEffect(() => {
    let alive = true;
    void (async () => {
      const draft = await loadDraftFromServer().catch(() => null);
      if (!alive) return;
      setValues({ ...INITIAL_FORM, ...(draft ?? {}) });
      hydratedRef.current = true;
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      void saveDraftToServer(values);
    }, 650);
    onValuesChange?.(values);
  }, [values, onValuesChange]);

  const profileId = values.studentProfileId.trim();

  useEffect(() => {
    if (!profileId) {
      credsLoadedForRef.current = null;
      return;
    }
    if (values.notesText.trim()) return;
    if (credsLoadedForRef.current === profileId) return;
    credsLoadedForRef.current = profileId;
    void authFetch(
      `/api/dolphin/profile-creds?profileId=${encodeURIComponent(profileId)}`,
      { cache: "no-store" },
    )
      .then(async (res) => {
        const json = (await res.json().catch(() => null)) as
          | {
              ok: true;
              creds: {
                mailReaderLine?: string;
                mailProvider?: "gmail" | "hotmail";
              } | null;
            }
          | { ok: false }
          | null;
        if (!res.ok || !json?.ok) return;
        const line = json.creds?.mailReaderLine?.trim() ?? "";
        if (!line) return;
        setValues((prev) => ({
          ...prev,
          notesText: line,
          notesMailProvider:
            json.creds?.mailProvider === "hotmail" ? "hotmail" : "gmail",
        }));
      })
      .catch(() => {});
  }, [profileId, values.notesText]);

  const isActive = state.status === "running" || state.status === "paused";

  const pairs = useMemo<ProfilePair[]>(() => {
    if (!profileId) return [];
    const notesLine = firstNonEmptyLine(values.notesText);
    const refRaw = firstNonEmptyLine(values.preplyRefLinksText);
    const refLink = refRaw ? normalizePreplyReferralLink(refRaw) : undefined;
    return [
      {
        name: profileId,
        proxy: null,
        notes: notesLine || undefined,
        preplyRefLink: refLink ?? undefined,
      },
    ];
  }, [profileId, values.notesText, values.preplyRefLinksText]);

  const canRun = useMemo(
    () =>
      (state.status === "idle" ||
        state.status === "done" ||
        state.status === "cancelled" ||
        state.status === "failed") &&
      pairs.length > 0,
    [state.status, pairs.length],
  );

  useEffect(() => {
    if (!onBulkRunState) return;
    onBulkRunState({ pairs, values, canRun, preflightError: null });
  }, [pairs, values, canRun, onBulkRunState]);

  return (
    <div className={DOLPHIN_TOOL_STACK_CLASS}>
      <FormFields
        values={values}
        onChange={setValues}
        disabled={isActive}
        onSubjectChange={onSubjectChange}
        dolphinProfiles={dolphinProfiles}
        profilesLoading={profilesLoading}
      />
      <RunControls
        values={values}
        pairs={pairs}
        hideButton={!!onBulkRunState}
      />
    </div>
  );
}
