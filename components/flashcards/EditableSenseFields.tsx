"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useI18n } from "@/components/i18n-provider";
import { DictionaryInlineChips } from "@/components/dictionary/DictionaryInlineChips";
import type { DictionarySense } from "@/lib/types";
import {
  formatChipFieldLines,
  hasChipItems,
  parseChipFieldText,
} from "@/lib/flashcard-chip-fields";
import {
  FLASHCARD_DICTIONARY_EXAMPLES_MAX,
  plainTextFromExampleHtml,
} from "@/lib/flashcard-examples";
import {
  formatFlashcardBilingualMeaning,
  parseFlashcardBilingualMeaning,
} from "@/lib/flashcard-bilingual-meaning";

const RichTextEditor = dynamic(
  () => import("@/components/RichTextEditor").then((m) => m.RichTextEditor),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-[48px] animate-pulse rounded-lg bg-zinc-100 dark:bg-zinc-800" />
    ),
  },
);

const labelClass =
  "text-[11px] font-medium text-zinc-500 dark:text-zinc-400";
const areaClass =
  "mt-0.5 w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm text-zinc-800 shadow-sm focus:border-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-200/80 dark:border-zinc-500 dark:bg-zinc-800 dark:text-zinc-100 dark:focus:ring-zinc-600";
const readBlockClass =
  "mt-0.5 cursor-text rounded-md px-1 py-0.5 text-sm leading-snug text-zinc-700 transition-colors hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800/50";
const readMutedClass = `${readBlockClass} text-zinc-400 italic dark:text-zinc-500`;
const exampleListClass =
  "mt-0.5 space-y-1 rounded-lg border border-zinc-200/80 bg-zinc-50/60 p-2.5 text-xs leading-relaxed text-zinc-800 dark:border-zinc-700/80 dark:bg-zinc-800/50 dark:text-zinc-200";

export type EditableFieldId =
  | "wordFamily"
  | "vietnamese"
  | "meaning"
  | "collocations"
  | "phrasalVerbs"
  | "synonyms"
  | "antonyms"
  | "paraphrases"
  | "example-0"
  | "example-1"
  | "reading";

function FieldLabel({ children }: { children: React.ReactNode }) {
  return <p className={labelClass}>{children}</p>;
}

function ReadBlock({
  children,
  empty,
  onEdit,
  className = readBlockClass,
}: {
  children: React.ReactNode;
  empty?: boolean;
  onEdit: () => void;
  className?: string;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      className={empty ? readMutedClass : className}
      onDoubleClick={(e) => {
        e.preventDefault();
        onEdit();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onEdit();
        }
      }}
    >
      {children}
    </div>
  );
}

function ChipEditor({
  label,
  value,
  editing,
  onStartEdit,
  onChange,
  onDone,
  hideWhenEmpty,
  placeholder,
}: {
  label: string;
  value: string[];
  editing: boolean;
  onStartEdit: () => void;
  onChange: (items: string[]) => void;
  onDone: () => void;
  hideWhenEmpty?: boolean;
  placeholder: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (editing) ref.current?.focus();
  }, [editing]);

  if (!editing && hideWhenEmpty && !hasChipItems(value)) {
    return null;
  }

  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      {editing ? (
        <textarea
          ref={ref}
          rows={2}
          defaultValue={formatChipFieldLines(value)}
          placeholder={placeholder}
          className={`${areaClass} resize-y font-mono text-xs leading-relaxed`}
          onBlur={(e) => {
            onChange(parseChipFieldText(e.target.value));
            onDone();
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              onDone();
            }
          }}
        />
      ) : (
        <ReadBlock empty={!hasChipItems(value)} onEdit={onStartEdit}>
          {hasChipItems(value) ? (
            <DictionaryInlineChips items={value} naLabel="—" dense hideWhenEmpty />
          ) : (
            <span className="text-xs">—</span>
          )}
        </ReadBlock>
      )}
    </div>
  );
}

export type EditableSenseFieldsProps = {
  sense: DictionarySense;
  wordFamily?: string[];
  readingExampleHtml?: string;
  showWordFamily?: boolean;
  showReading?: boolean;
  /** Lemma for `{lemma}: {vi} - {en}` meaning format (tidy / flashcards). */
  meaningLemma?: string;
  /** Denser layout (add-word popup): meanings in one block, synonyms|antonyms side by side, empty lists hidden. */
  compact?: boolean;
  onSenseChange: (sense: DictionarySense) => void;
  onWordFamilyChange?: (items: string[]) => void;
  onReadingExampleChange?: (html: string) => void;
};

export function EditableSenseFields({
  sense,
  wordFamily = [],
  readingExampleHtml = "",
  showWordFamily = true,
  showReading = true,
  meaningLemma = "",
  compact = false,
  onSenseChange,
  onWordFamilyChange,
  onReadingExampleChange,
}: EditableSenseFieldsProps) {
  const { t } = useI18n();
  const chipPh = t("flashcardChipFieldHint");
  const [editing, setEditing] = useState<EditableFieldId | null>(null);

  const parsedMeaning = parseFlashcardBilingualMeaning(sense.meaning);
  const meaningHead =
    meaningLemma.trim() || parsedMeaning.lemma?.trim() || "";
  const englishMeaning = parsedMeaning.english.trim();
  const vietnameseMeaning = parsedMeaning.vietnamese?.trim() ?? "";

  const patch = (p: Partial<DictionarySense>) =>
    onSenseChange({ ...sense, ...p });

  const patchBilingual = (vietnamese: string, english: string) => {
    patch({
      meaning: formatFlashcardBilingualMeaning(
        meaningHead,
        vietnamese,
        english,
      ),
    });
  };

  const displayExamples = sense.examples
    .map((e) => e.trim())
    .filter(Boolean)
    .slice(0, FLASHCARD_DICTIONARY_EXAMPLES_MAX);

  const readingPlain = plainTextFromExampleHtml(readingExampleHtml);
  // sanitize-html (~86 KB gzip with its CSS parser) is loaded only when a card
  // has a reading example to show; until then the plain text is shown.
  const [readingSafe, setReadingSafe] = useState<{ src: string; html: string } | null>(null);
  useEffect(() => {
    if (!readingPlain) return;
    let cancelled = false;
    void import("@/lib/sanitize-html-app").then((m) => {
      if (!cancelled) setReadingSafe({ src: readingExampleHtml, html: m.sanitizeFlashcardDefinitionHtml(readingExampleHtml) });
    });
    return () => { cancelled = true; };
  }, [readingExampleHtml, readingPlain]);
  const showReadingBlock =
    showReading &&
    onReadingExampleChange &&
    (readingPlain.length > 0 || editing === "reading");

  const meaningRef = useRef<HTMLTextAreaElement>(null);
  const vietnameseRef = useRef<HTMLTextAreaElement>(null);
  const exampleRefs = useRef<(HTMLTextAreaElement | null)[]>([]);

  useEffect(() => {
    if (editing === "meaning") meaningRef.current?.focus();
    if (editing === "vietnamese") vietnameseRef.current?.focus();
    if (editing?.startsWith("example-")) {
      const i = Number(editing.split("-")[1]);
      exampleRefs.current[i]?.focus();
    }
  }, [editing]);

  return (
    <div className="space-y-2 text-[13px]">
      {showWordFamily && onWordFamilyChange ? (
        <ChipEditor
          label={t("wordFamily")}
          value={wordFamily}
          editing={editing === "wordFamily"}
          onStartEdit={() => setEditing("wordFamily")}
          onChange={onWordFamilyChange}
          onDone={() => setEditing(null)}
          hideWhenEmpty
          placeholder={chipPh}
        />
      ) : null}

      <div className={compact ? "rounded-lg border border-zinc-200/80 bg-white px-1.5 py-1 dark:border-zinc-700/80 dark:bg-zinc-900/40" : "space-y-2"}>
      <div>
        {compact ? null : <FieldLabel>{t("flashcardVietnameseMeaning")}</FieldLabel>}
        {editing === "vietnamese" ? (
          <textarea
            ref={vietnameseRef}
            rows={2}
            defaultValue={vietnameseMeaning}
            placeholder={t("flashcardVietnamesePlaceholder")}
            className={`${areaClass} resize-y`}
            onBlur={(e) => {
              patchBilingual(e.target.value.trim(), englishMeaning);
              setEditing(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setEditing(null);
            }}
          />
        ) : (
          <ReadBlock
            empty={!vietnameseMeaning}
            onEdit={() => setEditing("vietnamese")}
            className={compact ? `${readBlockClass} text-[15px] font-semibold text-zinc-900 dark:text-zinc-100` : readBlockClass}
          >
            {vietnameseMeaning || "—"}
          </ReadBlock>
        )}
      </div>
      <div>
        {compact ? null : <FieldLabel>{t("meaning")}</FieldLabel>}
        {editing === "meaning" ? (
          <textarea
            ref={meaningRef}
            rows={2}
            defaultValue={englishMeaning}
            className={`${areaClass} resize-y`}
            onBlur={(e) => {
              patchBilingual(vietnameseMeaning, e.target.value.trim());
              setEditing(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setEditing(null);
            }}
          />
        ) : (
          <ReadBlock
            empty={!englishMeaning.trim()}
            onEdit={() => setEditing("meaning")}
            className={compact ? `${readBlockClass} text-zinc-600 dark:text-zinc-400` : readBlockClass}
          >
            {englishMeaning.trim() || "—"}
          </ReadBlock>
        )}
      </div>
      </div>

      <ChipEditor
        label={t("collocations")}
        value={sense.collocations ?? []}
        editing={editing === "collocations"}
        onStartEdit={() => setEditing("collocations")}
        onChange={(items) => patch({ collocations: items })}
        onDone={() => setEditing(null)}
        hideWhenEmpty
        placeholder={chipPh}
      />

      <ChipEditor
        label={t("phrasalVerbs")}
        value={sense.phrasalVerbs ?? []}
        editing={editing === "phrasalVerbs"}
        onStartEdit={() => setEditing("phrasalVerbs")}
        onChange={(items) => patch({ phrasalVerbs: items })}
        onDone={() => setEditing(null)}
        hideWhenEmpty
        placeholder={chipPh}
      />

      <div className={compact ? "grid grid-cols-2 gap-x-3" : "space-y-2"}>
      <ChipEditor
        label={t("synonyms")}
        value={sense.synonyms}
        editing={editing === "synonyms"}
        onStartEdit={() => setEditing("synonyms")}
        onChange={(items) => patch({ synonyms: items })}
        onDone={() => setEditing(null)}
        hideWhenEmpty={false}
        placeholder={chipPh}
      />

      <ChipEditor
        label={t("antonyms")}
        value={sense.antonyms}
        editing={editing === "antonyms"}
        onStartEdit={() => setEditing("antonyms")}
        onChange={(items) => patch({ antonyms: items })}
        onDone={() => setEditing(null)}
        hideWhenEmpty={false}
        placeholder={chipPh}
      />
      </div>

      <ChipEditor
        label={t("paraphrases")}
        value={sense.paraphrases ?? []}
        editing={editing === "paraphrases"}
        onStartEdit={() => setEditing("paraphrases")}
        onChange={(items) => patch({ paraphrases: items })}
        onDone={() => setEditing(null)}
        hideWhenEmpty={compact}
        placeholder={chipPh}
      />

      <div>
        <FieldLabel>{t("example")}</FieldLabel>
        {editing?.startsWith("example-") ? (
          <div className="mt-0.5 space-y-1.5">
            {Array.from({ length: FLASHCARD_DICTIONARY_EXAMPLES_MAX }).map(
              (_, i) => {
                const fieldId = `example-${i}` as EditableFieldId;
                if (editing !== fieldId) return null;
                const ex = displayExamples[i] ?? "";
                return (
                  <textarea
                    key={i}
                    ref={(el) => {
                      exampleRefs.current[i] = el;
                    }}
                    rows={2}
                    defaultValue={ex}
                    placeholder={`${t("example")} ${i + 1}…`}
                    className={`${areaClass} resize-y text-xs`}
                    onBlur={(e) => {
                      const next = [...displayExamples];
                      next[i] = e.target.value.trim();
                      patch({
                        examples: next.filter(Boolean).slice(0, FLASHCARD_DICTIONARY_EXAMPLES_MAX),
                      });
                      setEditing(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setEditing(null);
                    }}
                  />
                );
              },
            )}
          </div>
        ) : displayExamples.length > 0 ? (
          <ul
            className={`${exampleListClass} cursor-text`}
            onDoubleClick={(e) => {
              const li = (e.target as HTMLElement).closest("li");
              const idx = li?.dataset.idx;
              setEditing(
                (`example-${idx ?? "0"}`) as EditableFieldId,
              );
            }}
          >
            {displayExamples.map((ex, i) => (
              <li key={i} data-idx={i}>
                {ex}
              </li>
            ))}
          </ul>
        ) : (
          <ReadBlock empty onEdit={() => setEditing("example-0")}>
            <span className="text-xs">—</span>
          </ReadBlock>
        )}
      </div>

      {showReadingBlock ? (
        <div>
          <FieldLabel>{t("flashcardFromReading")}</FieldLabel>
          {editing === "reading" ? (
            <div className="mt-0.5">
              <RichTextEditor
                value={readingExampleHtml}
                onChange={onReadingExampleChange!}
                placeholder={`${t("example")}…`}
                minHeightClassName="min-h-[56px]"
                compactSpacing
              />
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="mt-1 text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
              >
                {t("flashcardFieldDone")}
              </button>
            </div>
          ) : (
            <ReadBlock
              empty={!readingPlain}
              onEdit={() => setEditing("reading")}
            >
              {readingPlain && readingSafe?.src === readingExampleHtml ? (
                <div
                  className="prose prose-sm max-w-none text-xs leading-relaxed text-zinc-600 prose-p:my-0.5 dark:prose-invert dark:text-zinc-400"
                  dangerouslySetInnerHTML={{ __html: readingSafe.html }}
                />
              ) : readingPlain ? (
                <div className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">{readingPlain}</div>
              ) : (
                <span className="text-xs">—</span>
              )}
            </ReadBlock>
          )}
        </div>
      ) : null}
    </div>
  );
}
