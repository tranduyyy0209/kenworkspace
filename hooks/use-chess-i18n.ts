"use client";

import { useCallback, useMemo } from "react";

import { useI18n } from "@/components/i18n-provider";
import {
  chessFormatRelativeTime,
  getChessT,
  type ChessTranslationKey,
} from "@/lib/chess/chess-i18n";

export function useChessI18n() {
  const { locale } = useI18n();
  const ct = useMemo(() => getChessT(locale), [locale]);

  const ctf = useCallback(
    (key: ChessTranslationKey, vars: Record<string, string | number>) => {
      let s = ct(key);
      for (const [k, v] of Object.entries(vars)) {
        s = s.replaceAll(`{${k}}`, String(v));
      }
      return s;
    },
    [ct],
  );

  const relativeTime = useCallback(
    (at: number) => chessFormatRelativeTime(ct, at),
    [ct],
  );

  return { ct, ctf, locale, relativeTime };
}
