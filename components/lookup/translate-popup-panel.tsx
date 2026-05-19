"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2, X } from "lucide-react";
import { TranslationDetailContent } from "@/components/lookup/translation-detail-content";
import { authFetch } from "@/lib/auth-context";
import { translateLangPair } from "@/lib/translate-lang";
import type { TranslationLookupResult } from "@/lib/types";

export function TranslatePopupPanel() {
    const searchParams = useSearchParams();
    const initialText =
        searchParams.get("text")?.trim() ??
        searchParams.get("word")?.trim() ??
        "";
    const sentenceContext = searchParams.get("context")?.trim() ?? "";

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<TranslationLookupResult | null>(null);
    const abortRef = useRef<AbortController | null>(null);

    useEffect(() => {
        if (!initialText) {
            abortRef.current?.abort();
            setLoading(false);
            setError(null);
            setResult(null);
            return;
        }

        setLoading(true);
        setError(null);
        setResult(null);
        abortRef.current?.abort();
        const ctrl = new AbortController();
        abortRef.current = ctrl;

        const { sourceLang, targetLang } = translateLangPair(initialText);
        authFetch("/api/translate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                text: initialText,
                sourceLang,
                targetLang,
                context: sentenceContext || undefined,
                detailed: true,
            }),
            signal: ctrl.signal,
        } as RequestInit)
            .then(async (r) => {
                const data = (await r.json()) as TranslationLookupResult & { error?: string };
                if (ctrl.signal.aborted) return;
                if (!r.ok) {
                    setError(
                        data.error ??
                            (r.status === 401
                                ? "Log in at kenworkspace.netlify.app first, then try again."
                                : "Translation failed"),
                    );
                    return;
                }
                if (data?.error) {
                    setError(data.error);
                    return;
                }
                setResult(data);
            })
            .catch((e) => {
                if ((e as Error)?.name === "AbortError") return;
                setError("Translation failed");
            })
            .finally(() => {
                if (!ctrl.signal.aborted) setLoading(false);
            });

        return () => ctrl.abort();
    }, [initialText, sentenceContext]);

    const meta: string[] = [];
    if (result?.ipaUs) meta.push(result.ipaUs);
    if (result?.senses?.[0]?.partOfSpeech) meta.push(result.senses[0].partOfSpeech);
    if (result?.translation) meta.push(result.translation);

    return (
        <div className="max-h-[100dvh] overflow-y-auto bg-white p-3 text-sm dark:bg-zinc-900">
            <div className="mb-2 flex items-center justify-between gap-2 border-b border-zinc-100 pb-2 dark:border-zinc-800">
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Translate</h2>
                <button
                    type="button"
                    onClick={() => window.close()}
                    className="rounded p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    aria-label="Close"
                >
                    <X className="h-4 w-4" />
                </button>
            </div>

            {!initialText ? (
                <p className="text-xs text-zinc-500">Select text, then run the Translate bookmark.</p>
            ) : (
                <>
                    <p className="truncate text-xs leading-snug">
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                            {initialText}
                        </span>
                        {meta.length > 0 ? (
                            <span className="text-zinc-500"> · {meta.join(" · ")}</span>
                        ) : loading ? (
                            <span className="text-zinc-400"> · …</span>
                        ) : null}
                    </p>
                    {sentenceContext ? (
                        <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-zinc-500">
                            {sentenceContext}
                        </p>
                    ) : null}

                    <div className="mt-2">
                        {loading ? (
                            <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                Translating…
                            </div>
                        ) : error ? (
                            <p className="text-xs text-red-600 dark:text-red-300">{error}</p>
                        ) : result ? (
                            <TranslationDetailContent result={result} omitPrimary compact />
                        ) : null}
                    </div>
                </>
            )}
        </div>
    );
}
