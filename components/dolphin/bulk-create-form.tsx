"use client";

import { useMemo, useState } from "react";
import {
  DEFAULT_BROWSER_VERSION,
  DEFAULT_NAME_PREFIX,
  DEFAULT_PLATFORM,
  DEFAULT_START_INDEX,
} from "@/lib/dolphin/constants";
import { useDolphin } from "@/lib/dolphin/context";
import {
  parseExtraTabUrlsList,
  parseNotesList,
  parseProfileNamesList,
  parseProxyList,
  parseUrlList,
} from "@/lib/dolphin/parsers";
import type {
  BulkCreateFormValues,
  ProfilePair,
} from "@/lib/dolphin/types";
import { DolphinHostingBanner } from "@/components/dolphin/dolphin-hosting-banner";
import { FormFields } from "@/components/dolphin/form-fields";
import { RunControls } from "@/components/dolphin/run-controls";

const DEFAULT_AFTER_PREPLY_URL =
  "https://preply.com/en/online/english-tutors?priceRange=7-20&cf=1&sort=price_lowest&CoB=NE%2CNG%2CZA";

const INITIAL_FORM: BulkCreateFormValues = {
  useExistingProfiles: false,
  namePrefix: DEFAULT_NAME_PREFIX,
  startIndex: DEFAULT_START_INDEX,
  platform: DEFAULT_PLATFORM,
  browserVersion: DEFAULT_BROWSER_VERSION,
  tag: "",
  autoFingerprint: true,
  proxiesText: "",
  profileNamesText: "",
  notesText: "",
  preplyRefLinksText: "",
  afterPreplyUrlsText: DEFAULT_AFTER_PREPLY_URL,
};

export function BulkCreateForm() {
  const [values, setValues] = useState<BulkCreateFormValues>(INITIAL_FORM);
  const { state } = useDolphin();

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
    () => parseUrlList(values.preplyRefLinksText),
    [values.preplyRefLinksText],
  );
  const { errors: extraTabUrlErrors } = useMemo(
    () => parseExtraTabUrlsList(values.afterPreplyUrlsText),
    [values.afterPreplyUrlsText],
  );

  const pairs = useMemo<ProfilePair[]>(() => {
    if (parsedNames.length !== parsedProxies.length) return [];
    return parsedProxies.map((proxy, i) => ({
      name: parsedNames[i],
      proxy,
      notes: parsedNotes[i],
      preplyRefLink: parsedRefLinks[i],
    }));
  }, [
    parsedNames,
    parsedProxies,
    parsedNotes,
    parsedRefLinks,
  ]);

  const preflightError = useMemo<string | null>(() => {
    if (proxyErrors.length > 0) return "Fix proxy parse errors first.";
    if (nameErrors.length > 0) return "Fix name parse errors first.";
    if (refLinkErrors.length > 0) return "Fix Preply ref link errors first.";
    if (extraTabUrlErrors.length > 0) {
      return "Fix optional extra-tab URL errors first.";
    }
    if (parsedNames.length === 0) return "Add at least one profile name.";
    if (parsedProxies.length === 0) return "Add at least one proxy.";
    if (parsedNames.length !== parsedProxies.length) {
      return `Names (${parsedNames.length}) and proxies (${parsedProxies.length}) count must match.`;
    }
    if (parsedNotes.length > 0 && parsedNotes.length !== parsedNames.length) {
      return `Notes (${parsedNotes.length}) and names (${parsedNames.length}) count must match (or notes empty).`;
    }
    if (parsedRefLinks.length > 0 && parsedRefLinks.length !== parsedNames.length) {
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
    extraTabUrlErrors,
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
      <DolphinHostingBanner />
      <div className="mx-auto w-full max-w-3xl space-y-6">
        <FormFields values={values} onChange={setValues} disabled={isActive} />
        <div className="flex items-center justify-end">
          <RunControls
            values={values}
            pairs={pairs}
            proxyErrors={proxyErrors}
            nameErrors={nameErrors}
            extraTabUrlErrors={extraTabUrlErrors}
            preflightError={preflightError}
          />
        </div>
      </div>
    </section>
  );
}
