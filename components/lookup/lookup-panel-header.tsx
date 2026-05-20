"use client";

import { WordPronounceButton } from "@/components/word-pronounce-button";
import { useI18n } from "@/components/i18n-provider";

type Props = {
    word: string;
    ipa?: string | null;
    partOfSpeech?: string | null;
    meaning?: string | null;
    loading?: boolean;
    onClose: () => void;
};

export function LookupPanelHeader({
    word,
    ipa,
    partOfSpeech,
    meaning,
    loading,
    onClose,
}: Props) {
    const { t } = useI18n();
    const meta: string[] = [];
    if (ipa) meta.push(ipa);
    if (partOfSpeech) meta.push(partOfSpeech);
    if (meaning) meta.push(meaning);
    else if (loading) meta.push("…");

    return (
        <div className="flex shrink-0 items-center gap-2 border-b border-zinc-100 px-3 py-2 dark:border-zinc-800">
            <p className="min-w-0 flex-1 truncate text-xs leading-snug">
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">{word}</span>
                {meta.length > 0 ? (
                    <span className="font-normal text-zinc-500 dark:text-zinc-400">
                        {" · "}
                        {meta.join(" · ")}
                    </span>
                ) : null}
            </p>
            <div className="flex shrink-0 items-center gap-1">
                <WordPronounceButton
                    text={word}
                    label={t("pronounceWord")}
                />
                {meaning && !loading ? (
                    <WordPronounceButton
                        text={meaning}
                        label={t("pronounceMeaning")}
                    />
                ) : null}
            </div>
            <button
                type="button"
                className="shrink-0 rounded-lg px-2 py-1 text-[11px] font-semibold text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onClose}
            >
                Close
            </button>
        </div>
    );
}
