"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Loader2, X } from "lucide-react";
import { authFetch } from "@/lib/auth-context";
import { upsertSearchedWord } from "@/lib/library-storage";
import {
    getFlashcardSets,
    addFlashcard,
    createFlashcardSet,
    type FlashcardSet,
} from "@/lib/flashcard-storage";
import type { DictionaryEntry, PartOfSpeech } from "@/lib/types";
import { dictionaryPosToFlashcardDb, formatWordWithPosShort } from "@/lib/dictionary-pos";
import { TranslatePopupPanel } from "@/components/lookup/translate-popup-panel";
import { WordPronounceButton } from "@/components/word-pronounce-button";
import { useI18n } from "@/components/i18n-provider";

function DefinePopupRouter() {
    const searchParams = useSearchParams();
    if (searchParams.get("mode") === "translate") {
        return <TranslatePopupPanel />;
    }
    return <DefineVocabPopupInner />;
}

function DefineVocabPopupInner() {
    const { t } = useI18n();
    const searchParams = useSearchParams();
    const initialWord = searchParams.get("word")?.trim() ?? "";

    // Form state
    const [word, setWord] = useState(initialWord);
    const [definition, setDefinition] = useState("");
    const [example, setExample] = useState("");
    const [posCode, setPosCode] = useState<PartOfSpeech | null>(null);
    const [ipa, setIpa] = useState("");

    // Sets
    const [sets, setSets] = useState<FlashcardSet[]>([]);
    const [selectedSetId, setSelectedSetId] = useState("");
    const [showCreateSet, setShowCreateSet] = useState(false);
    const [newSetName, setNewSetName] = useState("");

    // Loading / status
    const [defLoading, setDefLoading] = useState(false);
    const [defError, setDefError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [creatingSet, setCreatingSet] = useState(false);

    const abortRef = useRef<AbortController | null>(null);

    // Load sets + auto-fetch definition
    useEffect(() => {
        // Load flashcard sets
        getFlashcardSets()
            .then((loaded) => {
                const sorted = [...loaded].sort((a, b) =>
                    a.pinned === b.pinned ? 0 : a.pinned ? -1 : 1,
                );
                setSets(sorted);
                if (sorted.length > 0) setSelectedSetId(sorted[0].id);
            })
            .catch(() => {});

        if (!initialWord) {
            abortRef.current?.abort();
            setDefLoading(false);
            setDefError(null);
            setPosCode(null);
            setIpa("");
            setWord("");
            setDefinition("");
            setExample("");
            return;
        }

        setWord(initialWord);
        setDefLoading(true);
        setDefError(null);
        abortRef.current?.abort();
        const ctrl = new AbortController();
        abortRef.current = ctrl;

        authFetch("/api/define", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ word: initialWord }),
            signal: ctrl.signal,
        } as RequestInit)
            .then((r) => r.json())
            .then((data) => {
                if (ctrl.signal.aborted) return;
                const parsed = data as DictionaryEntry;
                if (!parsed?.senses?.length) {
                    setDefError(t("flashcardDefineLoadError"));
                    setPosCode(null);
                    setIpa("");
                    return;
                }
                const sense = parsed.senses[0];
                const lemma = parsed.word?.trim() || initialWord.trim();
                setWord(formatWordWithPosShort(lemma, sense.partOfSpeech));
                setDefinition(sense.meaning ?? "");
                setExample(sense.examples?.[0] ?? "");
                setPosCode(sense.partOfSpeech);
                setIpa(sense.ipaUs?.trim() ?? "");
                // Background upsert to dictionary history
                upsertSearchedWord(parsed).catch(() => {});
            })
            .catch((e) => {
                if ((e as Error)?.name === "AbortError") return;
                setDefError(t("flashcardDefineLoadError"));
            })
            .finally(() => {
                if (!ctrl.signal.aborted) setDefLoading(false);
            });

        return () => ctrl.abort();
    }, [initialWord, t]);

    const handleCreateSet = async () => {
        const name = newSetName.trim() || "New set";
        setCreatingSet(true);
        try {
            const newSet = await createFlashcardSet(name);
            const loaded = await getFlashcardSets();
            setSets(loaded);
            setSelectedSetId(newSet.id);
            setShowCreateSet(false);
            setNewSetName("");
        } catch {
            // ignore
        } finally {
            setCreatingSet(false);
        }
    };

    const handleSave = async () => {
        if (!word.trim() || saving) return;
        setSaving(true);
        try {
            let setId = selectedSetId || sets[0]?.id;
            if (!setId) {
                const defaultSet = await createFlashcardSet("Vocabulary");
                const loaded = await getFlashcardSets();
                setSets(loaded);
                setId = defaultSet.id;
                setSelectedSetId(defaultSet.id);
            }
            await addFlashcard(
                setId,
                word.trim(),
                definition,
                example,
                posCode ? dictionaryPosToFlashcardDb(posCode) : undefined,
                ipa.trim() || undefined,
            );
            setSaved(true);
        } catch {
            // ignore
        } finally {
            setSaving(false);
        }
    };

    if (saved) {
        return (
            <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-white px-6 text-center dark:bg-zinc-900">
                <div className="text-4xl">✅</div>
                <p className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                    Saved to Vocabulary!
                </p>
                <a
                    href="/flashcards"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-zinc-500 hover:underline dark:text-zinc-400"
                >
                    Open vocabulary notes →
                </a>
                <button
                    type="button"
                    onClick={() => window.close()}
                    className="mt-2 text-xs text-zinc-400 hover:underline"
                >
                    Close
                </button>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-white p-5 dark:bg-zinc-900">
            {/* Header */}
            <div className="mb-4 flex items-center justify-between">
                <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                    Add new word
                </h2>
                <button
                    type="button"
                    onClick={() => window.close()}
                    className="rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-300"
                >
                    <X className="h-5 w-5" />
                </button>
            </div>

            <div className="space-y-4">
                {/* Select set */}
                <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                        Select set
                    </label>
                    {showCreateSet ? (
                        <div className="mt-1 flex gap-2">
                            <input
                                type="text"
                                value={newSetName}
                                onChange={(e) => setNewSetName(e.target.value)}
                                onKeyDown={(e) => { if (e.key === "Enter") void handleCreateSet(); }}
                                placeholder="Set name"
                                autoFocus
                                className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
                            />
                            <button
                                type="button"
                                onClick={() => void handleCreateSet()}
                                disabled={creatingSet}
                                className="rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
                            >
                                {creatingSet ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create"}
                            </button>
                            <button
                                type="button"
                                onClick={() => setShowCreateSet(false)}
                                className="rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-600 dark:text-zinc-300"
                            >
                                Cancel
                            </button>
                        </div>
                    ) : (
                        <>
                            <select
                                value={selectedSetId}
                                onChange={(e) => setSelectedSetId(e.target.value)}
                                className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
                            >
                                <option value="">Select set</option>
                                {sets.map((s) => (
                                    <option key={s.id} value={s.id}>
                                        {s.name}{s.pinned ? " 📌" : ""}
                                    </option>
                                ))}
                            </select>
                            <button
                                type="button"
                                onClick={() => setShowCreateSet(true)}
                                className="mt-2 text-sm text-zinc-700 hover:underline dark:text-zinc-400"
                            >
                                Or Create New Set
                            </button>
                        </>
                    )}
                </div>

                {/* Word */}
                <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                        Word or phrase
                    </label>
                    <div className="mt-1 flex gap-2">
                        <input
                            type="text"
                            value={word}
                            onChange={(e) => setWord(e.target.value)}
                            className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
                        />
                        <WordPronounceButton text={word} label={t("pronounceWord")} />
                    </div>
                </div>

                <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                        {t("flashcardIpaLabel")}
                    </label>
                    <input
                        type="text"
                        value={ipa}
                        onChange={(e) => setIpa(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
                        placeholder={t("flashcardIpaPlaceholder")}
                    />
                </div>

                {/* Definition */}
                <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                        Definition
                        {defLoading ? (
                            <span className="ml-2 inline-flex items-center gap-1 text-zinc-400">
                                <Loader2 className="h-3 w-3 animate-spin" /> {t("flashcardAutoDefining")}
                            </span>
                        ) : null}
                        {defError ? (
                            <span className="ml-2 text-red-500">{defError}</span>
                        ) : null}
                    </label>
                    <div className="mt-1 flex gap-2">
                        <input
                            type="text"
                            value={definition}
                            onChange={(e) => setDefinition(e.target.value)}
                            placeholder="Enter definition…"
                            className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
                        />
                        <WordPronounceButton
                            text={definition}
                            label={t("pronounceMeaning")}
                        />
                    </div>
                </div>

                {/* Example */}
                <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                        Example
                    </label>
                    <textarea
                        value={example}
                        onChange={(e) => setExample(e.target.value)}
                        placeholder="Example…"
                        rows={2}
                        className="mt-1 w-full resize-none rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
                    />
                </div>
            </div>

            {/* Actions */}
            <div className="mt-6 flex flex-col gap-3">
                <button
                    type="button"
                    onClick={() => void handleSave()}
                    disabled={!word.trim() || saving}
                    className="w-full rounded-lg bg-red-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50 dark:bg-red-600 dark:hover:bg-red-700"
                >
                    {saving ? (
                        <span className="inline-flex items-center justify-center gap-2">
                            <Loader2 className="h-4 w-4 animate-spin" /> Saving…
                        </span>
                    ) : "Save"}
                </button>
                <a
                    href="/flashcards"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block text-center text-sm text-zinc-600 hover:underline dark:text-zinc-400"
                >
                    Open vocabulary notes
                </a>
            </div>
        </div>
    );
}

export default function DefinePopupPage() {
    return (
        <Suspense>
            <DefinePopupRouter />
        </Suspense>
    );
}
