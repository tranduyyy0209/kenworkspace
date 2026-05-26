"use client";

import { useEffect, useMemo, useState } from "react";
import {
  DEFAULT_NAME_PREFIX,
  DEFAULT_START_INDEX,
} from "@/lib/dolphin/constants";
import { useDolphin } from "@/lib/dolphin/context";
import {
  parseNotesList,
  parseProfileNamesList,
  parseProxyList,
  parsePreplyRefLinkList,
} from "@/lib/dolphin/parsers";
import type { BulkCreateFormValues, ProfilePair } from "@/lib/dolphin/types";
import { FormFields } from "@/components/dolphin/form-fields";
import { RunControls } from "@/components/dolphin/run-controls";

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
};

const BULK_CREATE_FORM_STORAGE_KEY = "dolphin-bulk-create-form-v1";

function loadBulkCreateFormDraft(): BulkCreateFormValues {
  if (typeof window === "undefined") return INITIAL_FORM;
  try {
    const raw = localStorage.getItem(BULK_CREATE_FORM_STORAGE_KEY);
    if (!raw) return INITIAL_FORM;
    const d = JSON.parse(raw) as Partial<BulkCreateFormValues>;
    return {
      ...INITIAL_FORM,
      tag: typeof d.tag === "string" ? d.tag : INITIAL_FORM.tag,
      proxiesText:
        typeof d.proxiesText === "string"
          ? d.proxiesText
          : INITIAL_FORM.proxiesText,
      profileNamesText:
        typeof d.profileNamesText === "string"
          ? d.profileNamesText
          : INITIAL_FORM.profileNamesText,
      notesText:
        typeof d.notesText === "string" ? d.notesText : INITIAL_FORM.notesText,
      notesMailProvider:
        d.notesMailProvider === "hotmail" || d.notesMailProvider === "gmail"
          ? d.notesMailProvider
          : INITIAL_FORM.notesMailProvider,
      preplyRefLinksText:
        typeof d.preplyRefLinksText === "string"
          ? d.preplyRefLinksText
          : INITIAL_FORM.preplyRefLinksText,
      selectedTutorProfileId:
        typeof d.selectedTutorProfileId === "string"
          ? d.selectedTutorProfileId
          : INITIAL_FORM.selectedTutorProfileId,
    };
  } catch {
    return INITIAL_FORM;
  }
}

function saveBulkCreateFormDraft(values: BulkCreateFormValues): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      BULK_CREATE_FORM_STORAGE_KEY,
      JSON.stringify({
        tag: values.tag,
        proxiesText: values.proxiesText,
        profileNamesText: values.profileNamesText,
        notesText: values.notesText,
        notesMailProvider: values.notesMailProvider,
        preplyRefLinksText: values.preplyRefLinksText,
        selectedTutorProfileId: values.selectedTutorProfileId,
      }),
    );
  } catch {
    /* quota / private mode */
  }
}

export function BulkCreateForm() {
  const [values, setValues] = useState<BulkCreateFormValues>(INITIAL_FORM);
  const [hydrated, setHydrated] = useState(false);
  const { state } = useDolphin();

  useEffect(() => {
    setValues(loadBulkCreateFormDraft());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    saveBulkCreateFormDraft(values);
  }, [hydrated, values]);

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
    if (proxyErrors.length > 0) return "Fix proxy parse errors first.";
    if (nameErrors.length > 0) return "Fix name parse errors first.";
    if (refLinkErrors.length > 0) return "Fix Preply ref link errors first.";
    if (parsedNames.length === 0) return null;
    if (parsedProxies.length === 0) {
      return "Add one ISP proxy line per account (Fetch proxies).";
    }
    if (parsedNames.length !== parsedProxies.length) {
      return `Names (${parsedNames.length}) and proxies (${parsedProxies.length}) must match — one line per account.`;
    }
    if (parsedNotes.length > 0 && parsedNotes.length !== parsedNames.length) {
      return `Notes (${parsedNotes.length}) and names (${parsedNames.length}) count must match (or notes empty).`;
    }
    if (
      parsedRefLinks.length > 0 &&
      parsedRefLinks.length !== parsedNames.length
    ) {
      return `Preply ref links (${parsedRefLinks.length}) and names (${parsedNames.length}) count must match (or links empty).`;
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
  ]);

  const isActive = state.status === "running" || state.status === "paused";

  return (
    <section className="mx-auto w-full max-w-6xl space-y-6 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
      <div className="flex items-start justify-between gap-4">
        <div className="w-full">
          <h1 className="text-center text-xl font-semibold text-zinc-900 dark:text-zinc-50">
            Bulk create profiles
          </h1>
        </div>
      </div>
      <div className="mx-auto w-full max-w-3xl space-y-6">
        <FormFields values={values} onChange={setValues} disabled={isActive} />
        <div className="flex items-center justify-end">
          <RunControls
            values={values}
            pairs={pairs}
            proxyErrors={proxyErrors}
            nameErrors={nameErrors}
            preflightError={preflightError}
          />
        </div>
      </div>
    </section>
  );
}
