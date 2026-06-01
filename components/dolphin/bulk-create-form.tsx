"use client";

import { useEffect, useMemo, useState } from "react";
import {
  DEFAULT_NAME_PREFIX,
  DEFAULT_START_INDEX,
} from "@/lib/dolphin/constants";
import { useDolphin } from "@/lib/dolphin/context";
import type { BulkCreateFormValues, ProfilePair } from "@/lib/dolphin/types";
import { FormFields } from "@/components/dolphin/form-fields";
import { RunControls } from "@/components/dolphin/run-controls";
import type { DolphinProfileOption } from "@/components/dolphin/dolphin-profile-id-select";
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
  notesMailProvider: "hotmail",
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
          : "hotmail",
      preplyRefLinksText:
        typeof d.preplyRefLinksText === "string" && d.preplyRefLinksText.includes("preply.com")
          ? d.preplyRefLinksText
          : INITIAL_FORM.preplyRefLinksText,
      selectedTutorProfileId:
        typeof d.selectedTutorProfileId === "string"
          ? d.selectedTutorProfileId
          : INITIAL_FORM.selectedTutorProfileId,
      lessonStartInput:
        typeof d.lessonStartInput === "string"
          ? d.lessonStartInput
          : INITIAL_FORM.lessonStartInput,
      selectedFarmProfileId:
        typeof d.selectedFarmProfileId === "string"
          ? d.selectedFarmProfileId
          : INITIAL_FORM.selectedFarmProfileId,
      studentProfileId:
        typeof d.studentProfileId === "string"
          ? d.studentProfileId
          : INITIAL_FORM.studentProfileId,
      studentCatalogSendInput:
        typeof d.studentCatalogSendInput === "string"
          ? d.studentCatalogSendInput
          : INITIAL_FORM.studentCatalogSendInput,
      studentSendInput:
        typeof d.studentSendInput === "string"
          ? d.studentSendInput
          : INITIAL_FORM.studentSendInput,
      cardNumber:
        typeof d.cardNumber === "string" ? d.cardNumber : INITIAL_FORM.cardNumber,
      cardExpiryDate:
        typeof d.cardExpiryDate === "string"
          ? d.cardExpiryDate
          : INITIAL_FORM.cardExpiryDate,
      cardCvv:
        typeof d.cardCvv === "string" ? d.cardCvv : INITIAL_FORM.cardCvv,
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
        lessonStartInput: values.lessonStartInput,
        selectedFarmProfileId: values.selectedFarmProfileId,
        studentProfileId: values.studentProfileId,
        studentCatalogSendInput: values.studentCatalogSendInput,
        studentSendInput: values.studentSendInput,
        cardNumber: values.cardNumber,
        cardExpiryDate: values.cardExpiryDate,
        cardCvv: values.cardCvv,
      }),
    );
  } catch {
    /* quota / private mode */
  }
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
  const [hydrated, setHydrated] = useState(false);
  const { state } = useDolphin();

  useEffect(() => {
    setValues(loadBulkCreateFormDraft());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    saveBulkCreateFormDraft(values);
    onValuesChange?.(values);
  }, [hydrated, values]);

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
    if (proxyErrors.length > 0) return "Fix proxy parse errors first.";
    if (nameErrors.length > 0) return "Fix name parse errors first.";
    if (refLinkErrors.length > 0) return "Fix Preply ref link errors first.";
    if (parsedNames.length === 0) return null;
    if (parsedProxies.length === 0) return "Add one proxy per account.";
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
  }, [parsedNames, parsedProxies, parsedNotes, parsedRefLinks, nameErrors, proxyErrors, refLinkErrors]);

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
