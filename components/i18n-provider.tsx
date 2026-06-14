"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode, } from "react";
import { type Locale, getT, getStoredLocale, setStoredLocale, loadViTranslations, type TranslationKey, } from "@/lib/i18n";
type I18nContextValue = {
    locale: Locale;
    setLocale: (locale: Locale) => void;
    t: (key: TranslationKey) => string;
    viReady: boolean;
};
const I18nContext = createContext<I18nContextValue | null>(null);
export function I18nProvider({ children }: {
    children: ReactNode;
}) {
    const [locale, setLocaleState] = useState<Locale>("en");
    const [viDict, setViDict] = useState<Record<TranslationKey, string> | null>(null);
    useEffect(() => {
        setLocaleState(getStoredLocale());
    }, []);
    useEffect(() => {
        if (locale !== "vi") return;
        let cancelled = false;
        void loadViTranslations().then((dict) => {
            if (!cancelled) setViDict(dict);
        });
        return () => { cancelled = true; };
    }, [locale]);
    const setLocale = useCallback((next: Locale) => {
        setLocaleState(next);
        setStoredLocale(next);
    }, []);
    const t = useMemo(() => getT(locale, viDict), [locale, viDict]);
    const value = useMemo(() => ({
        locale,
        setLocale,
        t,
        viReady: locale !== "vi" || viDict != null,
    }), [locale, setLocale, t, viDict]);
    return (<I18nContext.Provider value={value}>
      {children}
    </I18nContext.Provider>);
}
export function useI18n() {
    const ctx = useContext(I18nContext);
    if (!ctx)
        throw new Error("useI18n must be used within I18nProvider");
    return ctx;
}
