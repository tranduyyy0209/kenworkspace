"use client";

import { TranslationDetailContent } from "@/components/lookup/translation-detail-content";
import { useI18n } from "@/components/i18n-provider";
import type { TranslationLookupResult } from "@/lib/types";

type Props = {
  translateLoading: boolean;
  translateError: string | null;
  translateResult: TranslationLookupResult | null;
};

/** Unified lookup body — detailed translate covers context, senses, and related words. */
export function SelectionLookupDetailBody({
  translateLoading,
  translateError,
  translateResult,
}: Props) {
  const { t } = useI18n();

  if (translateLoading && !translateResult) {
    return (
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        {t("selectionLookupTranslating")}
      </p>
    );
  }
  if (translateError) {
    return <p className="text-xs text-red-600 dark:text-red-300">{translateError}</p>;
  }
  if (translateResult) {
    return (
      <>
        <TranslationDetailContent result={translateResult} omitPrimary />
        {translateLoading ? (
          <p className="mt-2 animate-pulse text-xs text-zinc-500 dark:text-zinc-400">
            {t("selectionLookupTranslating")}
          </p>
        ) : null}
      </>
    );
  }
  return null;
}
