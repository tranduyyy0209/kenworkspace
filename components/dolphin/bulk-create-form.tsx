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
import type { DolphinProfileOption } from "@/components/dolphin/dolphin-profile-id-select";
import { authFetch } from "@/lib/auth-context";
import {
  parseProxyList,
  parseNotesList,
  parsePreplyRefLinkList,
  parseProfileNamesList,
} from "@/lib/dolphin/parsers";

const INITIAL_FORM: BulkCreateFormValues = {
  useExistingProfiles: false,
  namePrefix: DEFAULT_NAME_PREFIX,
  startIndex: DEFAULT_START_INDEX,
  tag: "",
  proxiesText: "",
  profileNamesText: "",
  notesText: "",
  notesMailProvider: "gmail",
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
  bookSecondTrialFromCatalog: true,
};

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
}: {
  onSubjectChange?: (subject: string | undefined) => void;
  onValuesChange?: (values: BulkCreateFormValues) => void;
  /** When provided the "Create N profiles" button is hidden; parent drives it via Start profile. */
  onBulkRunState?: (s: BulkRunState) => void;
  dolphinProfiles?: DolphinProfileOption[] | null;
} = {}) {
  const [values, setValues] = useState<BulkCreateFormValues>(INITIAL_FORM);
  const hydratedRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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
    // Debounce to avoid spamming DB on every keystroke.
    saveTimerRef.current = setTimeout(() => {
      void saveDraftToServer(values);
    }, 650);
    onValuesChange?.(values);
  }, [values]);

  const isActive = state.status === "running" || state.status === "paused";

  const { parsed: parsedProxies, errors: proxyErrors } = useMemo(
    () => parseProxyList(values.proxiesText),
    [values.proxiesText],
  );
  const { parsed: parsedNames, errors: nameErrors } = useMemo(
    () => parseProfileNamesList(values.profileNamesText),
    [values.profileNamesText],
  );
  const parsedNotes = useMemo(
    () => parseNotesList(values.notesText),
    [values.notesText],
  );
  const { parsed: parsedRefLinks, errors: refLinkErrors } = useMemo(
    () => parsePreplyRefLinkList(values.preplyRefLinksText),
    [values.preplyRefLinksText],
  );

  const pairs = useMemo<ProfilePair[]>(() => {
    if (parsedNames.length !== parsedProxies.length) return [];
    return parsedProxies.map((proxy, i) => ({
      name: parsedNames[i],
      proxy,
      notes: parsedNotes[i],
      preplyRefLink: parsedRefLinks[i],
    }));
  }, [parsedNames, parsedProxies, parsedNotes, parsedRefLinks]);

  const preflightError = useMemo<string | null>(() => {
    if (proxyErrors.length > 0) {
      const first = proxyErrors[0]!;
      return `Proxy dòng ${first.line}: ${first.reason}`;
    }
    if (nameErrors.length > 0) return "Fix name parse errors first.";
    if (refLinkErrors.length > 0) return "Fix Preply ref link errors first.";
    if (parsedNames.length === 0) return null;
    if (parsedProxies.length === 0) return "Add a proxy.";
    // Old flow: user opens Farm + fetches ref link BEFORE running.
    // If a Farm is selected, require at least one ref link line to avoid Step 0 automation.
    if (values.selectedFarmProfileId?.trim() && parsedRefLinks.length === 0) {
      return "Get Preply referral link from Farm first (Farm profile → Open/Get Link), then run.";
    }
    // Card fields are optional; if provided, payment flow can run later in /api/dolphin/login.
    if (parsedNames.length !== parsedProxies.length) {
      return `Names (${parsedNames.length}) and proxies (${parsedProxies.length}) must match.`;
    }
    if (parsedNotes.length > 0 && parsedNotes.length !== parsedNames.length) {
      return `Notes (${parsedNotes.length}) and names (${parsedNames.length}) count must match.`;
    }
    if (parsedRefLinks.length > 0 && parsedRefLinks.length !== parsedNames.length) {
      return `Ref links (${parsedRefLinks.length}) and names (${parsedNames.length}) count must match.`;
    }
    return null;
  }, [
    parsedNames,
    parsedProxies,
    parsedNotes,
    parsedRefLinks,
    nameErrors,
    proxyErrors,
    refLinkErrors,
    values.selectedFarmProfileId,
  ]);

  const canRun = useMemo(
    () =>
      (state.status === "idle" ||
        state.status === "done" ||
        state.status === "cancelled" ||
        state.status === "failed") &&
      pairs.length > 0 &&
      preflightError === null,
    [state.status, pairs.length, preflightError],
  );

  useEffect(() => {
    if (!onBulkRunState) return;
    onBulkRunState({ pairs, values, canRun, preflightError });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pairs, values, canRun, preflightError, onBulkRunState]);

  return (
    <>
      <FormFields
        values={values}
        onChange={setValues}
        disabled={isActive}
        onSubjectChange={onSubjectChange}
        dolphinProfiles={dolphinProfiles}
      />
      <RunControls
        values={values}
        pairs={pairs}
        proxyErrors={proxyErrors}
        nameErrors={nameErrors}
        preflightError={preflightError}
        hideButton={!!onBulkRunState}
      />
    </>
  );
}
