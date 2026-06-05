"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { addQuestions, addTopicVocabItem, deleteQuestion, getQuestions, getTopic, getTopicVocab, removeTopicVocabItem, updateQuestion, updateTopicVocabItem, type SpeakingPart, type SpeakingQuestion, type Topic, type VocabItem, } from "@/lib/ielts-speaking-storage";
import { IeltsPracticePageShell } from "@/components/ielts/IeltsPracticePageShell";
import { PracticeModal } from "@/components/ielts-speaking/practice-modal";
import { speakingPartAccent } from "@/components/ielts-speaking/speaking-part-accent";
import { ArrowLeft, BookOpen, Check, ChevronLeft, ChevronRight, Mic, Pencil, Plus, Search, Trash2, X, } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import type { TranslationKey } from "@/lib/i18n";
function AddQuestionsModal({ topicId, onClose, onAdded, t, }: {
    topicId: string;
    onClose: () => void;
    onAdded: () => void;
    t: (k: TranslationKey) => string;
}) {
    const [part, setPart] = useState<SpeakingPart>("1");
    const [text, setText] = useState("");
    async function handleAdd() {
        const trimmed = text.trim();
        if (!trimmed)
            return;
        const count = await addQuestions(topicId, part, trimmed);
        setText("");
        onAdded();
        if (count > 0)
            onClose();
    }
    return (<div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} aria-hidden/>
      <div className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
        <div className="flex items-start justify-between gap-4">
          <h3 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {t("addQuestions")}
          </h3>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-300" aria-label={t("ariaClose")}>
            <X className="h-5 w-5"/>
          </button>
        </div>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          {part === "2" ? t("addQuestionsPart2Hint") : t("addQuestionsHint")}
        </p>
        <label className="mt-4 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
          {t("partLabelShort")}
        </label>
        <select value={part} onChange={(e) => setPart(e.target.value as SpeakingPart)} className="mt-1 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100">
          <option value="1">{t("part1Option")}</option>
          <option value="2">{t("part2Option")}</option>
          <option value="3">{t("part3Option")}</option>
        </select>
        <label className="mt-4 block text-sm font-medium text-zinc-700 dark:text-zinc-300">
          {part === "2" ? t("addQuestionsPart2Label") : t("addQuestionsQuestionsLabel")}
        </label>
        <textarea placeholder={part === "2" ? t("addQuestionsPart2Placeholder") : t("addQuestionsPlaceholder")} value={text} onChange={(e) => setText(e.target.value)} rows={8} className="mt-1 w-full resize-y rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"/>
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={() => void handleAdd()} disabled={!text.trim()} className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200">
            {t("addToPart").replace("{part}", part)}
          </button>
          <button type="button" onClick={onClose} className="rounded-lg border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 dark:border-zinc-700 dark:text-zinc-200">
            {t("cancel")}
          </button>
        </div>
      </div>
    </div>);
}
function VocabularyModal({ topicId, onClose, t, }: {
    topicId: string;
    onClose: () => void;
    t: (k: TranslationKey) => string;
}) {
    const [vocab, setVocab] = useState<VocabItem[]>([]);
    const [word, setWord] = useState("");
    const [explanation, setExplanation] = useState("");
    const [example, setExample] = useState("");
    const [editingIndex, setEditingIndex] = useState<number | null>(null);
    const [editWord, setEditWord] = useState("");
    const [editExplanation, setEditExplanation] = useState("");
    const [editExample, setEditExample] = useState("");
    const [searchQuery, setSearchQuery] = useState("");
    useEffect(() => {
        let cancelled = false;
        getTopicVocab(topicId).then((data) => {
            if (!cancelled)
                setVocab(data);
        });
        return () => {
            cancelled = true;
        };
    }, [topicId]);
    async function refreshVocab() {
        const data = await getTopicVocab(topicId);
        setVocab(data);
    }
    async function handleAdd() {
        const w = word.trim();
        if (!w)
            return;
        await addTopicVocabItem(topicId, w, explanation.trim() || undefined, example.trim() || undefined);
        setWord("");
        setExplanation("");
        setExample("");
        await refreshVocab();
    }
    function startEdit(idx: number) {
        const item = vocab[idx];
        setEditWord(item.word);
        setEditExplanation(item.explanation ?? "");
        setEditExample(item.example ?? "");
        setEditingIndex(idx);
    }
    function cancelEdit() {
        setEditingIndex(null);
    }
    async function handleSaveEdit(idx: number) {
        const w = editWord.trim();
        if (!w)
            return;
        await updateTopicVocabItem(topicId, idx, w, editExplanation.trim() || undefined, editExample.trim() || undefined);
        cancelEdit();
        await refreshVocab();
    }
    async function handleRemove(index: number) {
        await removeTopicVocabItem(topicId, index);
        if (editingIndex === index)
            cancelEdit();
        else if (editingIndex !== null && editingIndex > index)
            setEditingIndex(editingIndex - 1);
        await refreshVocab();
    }
    return (<div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} aria-hidden/>
      <div className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2">
            <BookOpen className="h-6 w-6 text-zinc-600 dark:text-zinc-400"/>
            <h3 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              {t("vocabAndExplanation")}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-300" aria-label={t("ariaClose")}>
            <X className="h-5 w-5"/>
          </button>
        </div>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          Review before speaking. Add words and short explanations for this topic.
        </p>

        {vocab.length > 5 && (<div className="mt-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"/>
              <input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder={t("searchPlaceholder")} className="w-full rounded-xl border border-zinc-300 bg-white py-2 pl-9 pr-3 text-sm text-zinc-900 placeholder:text-zinc-400 dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"/>
            </div>
          </div>)}

        <div className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <div className="space-y-2">
              <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                {t("wordPhraseLabel")} <span className="text-red-500">*</span>
              </label>
              <input type="text" placeholder="e.g. take up a hobby" value={word} onChange={(e) => setWord(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void handleAdd())} className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"/>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                {t("explanationOptional")}
              </label>
              <input type="text" placeholder="e.g. to start doing a hobby" value={explanation} onChange={(e) => setExplanation(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void handleAdd())} className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"/>
            </div>
            <button type="button" onClick={() => void handleAdd()} disabled={!word.trim()} className="shrink-0 rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700">
              {t("add")}
            </button>
          </div>
          <div className="space-y-2">
            <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
              {t("exampleOptional")}
            </label>
            <textarea placeholder="e.g. I took up painting last year" value={example} onChange={(e) => setExample(e.target.value)} rows={3} className="w-full resize-y rounded-xl border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900 placeholder:text-zinc-400 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"/>
          </div>
        </div>

        {vocab.length === 0 ? (<p className="mt-4 rounded-lg border border-dashed border-zinc-300 bg-zinc-50/50 py-4 text-center text-sm text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800/50 dark:text-zinc-400">
            {t("noVocabYet")}
          </p>) : (() => {
            const filtered = searchQuery.trim()
                ? vocab
                    .map((item, originalIdx) => ({ item, originalIdx }))
                    .filter(({ item }) => item.word.toLowerCase().includes(searchQuery.trim().toLowerCase()) ||
                    (item.explanation?.toLowerCase().includes(searchQuery.trim().toLowerCase()) ?? false) ||
                    (item.example?.toLowerCase().includes(searchQuery.trim().toLowerCase()) ?? false))
                : vocab.map((item, originalIdx) => ({ item, originalIdx }));
            return filtered.length === 0 ? (<p className="mt-4 rounded-lg border border-dashed border-zinc-300 bg-zinc-50/50 py-4 text-center text-sm text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800/50 dark:text-zinc-400">
              {t("noSearchResults")}
            </p>) : (<ul className="mt-4 space-y-2">
            {filtered.map(({ item, originalIdx }) => (<li key={`${item.word}-${originalIdx}`} className="rounded-xl border border-zinc-200 bg-zinc-50/50 p-3 dark:border-zinc-700 dark:bg-zinc-800/50">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    {editingIndex === originalIdx ? (<>
                        <input type="text" value={editWord} onChange={(e) => setEditWord(e.target.value)} onKeyDown={(e) => {
                            if (e.key === "Enter") {
                                e.preventDefault();
                                void handleSaveEdit(originalIdx);
                            }
                            if (e.key === "Escape")
                                cancelEdit();
                        }} placeholder="Word / phrase" className="block w-full border-0 border-b border-transparent bg-transparent px-0 py-0 font-medium text-zinc-900 outline-none focus:border-amber-500 dark:text-zinc-100" autoFocus/>
                        <input type="text" value={editExplanation} onChange={(e) => setEditExplanation(e.target.value)} onKeyDown={(e) => {
                            if (e.key === "Enter") {
                                e.preventDefault();
                                void handleSaveEdit(originalIdx);
                            }
                            if (e.key === "Escape")
                                cancelEdit();
                        }} placeholder="Explanation (optional)" className="block w-full border-0 border-b border-transparent bg-transparent px-0 py-0 text-sm text-zinc-600 outline-none focus:border-amber-500 dark:text-zinc-400"/>
                        <div className="flex flex-col gap-0.5">
                          <span className="text-sm italic text-zinc-500 dark:text-zinc-400">e.g.</span>
                          <textarea value={editExample} onChange={(e) => setEditExample(e.target.value)} onKeyDown={(e) => {
                            if (e.key === "Escape")
                                cancelEdit();
                        }} placeholder="Example (optional, multiple lines OK)" rows={3} className="min-h-[4rem] w-full resize-y rounded border border-zinc-300 bg-white px-2 py-1.5 text-base text-zinc-500 outline-none focus:border-amber-500 dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-400"/>
                        </div>
                      </>) : (<>
                        <p className="cursor-text font-medium text-zinc-900 dark:text-zinc-100" onClick={() => startEdit(originalIdx)} role="button" tabIndex={0} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), startEdit(originalIdx))}>
                          {item.word}
                        </p>
                        {item.explanation && (<p className="cursor-text text-sm text-zinc-600 dark:text-zinc-400" onClick={() => startEdit(originalIdx)} role="button" tabIndex={0} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), startEdit(originalIdx))}>
                            {item.explanation}
                          </p>)}
                        {item.example && (<p className="cursor-text whitespace-pre-line text-base italic text-zinc-500 dark:text-zinc-400" onClick={() => startEdit(originalIdx)} role="button" tabIndex={0} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), startEdit(originalIdx))}>
                            e.g. {item.example}
                          </p>)}
                      </>)}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button type="button" onClick={() => editingIndex === originalIdx ? void handleSaveEdit(originalIdx) : startEdit(originalIdx)} className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-700 dark:hover:text-zinc-300" aria-label={editingIndex === originalIdx ? t("saveButton") : t("editLabel")}>
                      {editingIndex === originalIdx ? (<Check className="h-4 w-4 text-green-600 dark:text-green-400"/>) : (<Pencil className="h-4 w-4"/>)}
                    </button>
                    {editingIndex !== originalIdx && (<button type="button" onClick={() => void handleRemove(originalIdx)} className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950 dark:hover:text-red-400" aria-label={t("deleteButton")}>
                        <Trash2 className="h-4 w-4"/>
                      </button>)}
                  </div>
                </div>
              </li>))}
          </ul>);
        })()}
      </div>
    </div>);
}
function parsePart2Cue(text: string): {
    question: string;
    points: string[];
} {
    const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const lines = normalized
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
    if (lines.length === 0)
        return { question: text, points: [] };
    if (lines.length === 1)
        return { question: lines[0], points: [] };
    return { question: lines[0], points: lines.slice(1) };
}
function QuestionItem({ q, onEdited, onDelete, onPractice, t, }: {
    q: SpeakingQuestion;
    onEdited: () => void;
    onDelete: (id: string) => void;
    onPractice: (q: SpeakingQuestion) => void;
    t: (k: TranslationKey) => string;
}) {
    const [editing, setEditing] = useState(false);
    const [editText, setEditText] = useState(q.text);
    const isPart2 = q.part === "2";
    const part2Parsed = isPart2 ? parsePart2Cue(q.text) : null;
    async function saveEdit() {
        const trimmed = editText.trim();
        if (trimmed && trimmed !== q.text) {
            await updateQuestion(q.id, { text: trimmed });
            onEdited();
        }
        setEditing(false);
        setEditText(q.text);
    }
    useEffect(() => {
        setEditText(q.text);
    }, [q.text]);
    return (<li className="rounded-xl border border-zinc-200 bg-white p-3 shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
      {editing ? (<div className="space-y-2">
          <textarea value={editText} onChange={(e) => setEditText(e.target.value)} rows={2} className="w-full resize-y rounded-lg border border-zinc-300 bg-white px-2 py-1.5 text-sm dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100" autoFocus/>

          <div className="flex gap-2">
            <button type="button" onClick={() => void saveEdit()} className="rounded bg-zinc-900 px-2 py-1 text-xs font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
              {t("saveLabel")}
            </button>

            <button type="button" onClick={() => {
                setEditing(false);
                setEditText(q.text);
            }} className="rounded border border-zinc-200 px-2 py-1 text-xs text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
              {t("cancel")}
            </button>
          </div>
        </div>) : part2Parsed && part2Parsed.points.length > 0 ? (<div className="space-y-2">
          <div className="flex items-start gap-2">
            <button type="button" onClick={() => onPractice(q)} className="min-w-0 flex-1 text-left text-sm font-medium leading-relaxed text-zinc-800 dark:text-zinc-200">
              {part2Parsed.question}
            </button>

            <div className="flex shrink-0 items-start gap-0.5">
              <button type="button" onClick={() => onPractice(q)} className="rounded-lg p-1.5 text-zinc-400 hover:bg-emerald-50 hover:text-emerald-600 dark:hover:bg-emerald-950 dark:hover:text-emerald-400" title="Practice (voice + AI score)" aria-label="Practice">
                <Mic className="h-4 w-4"/>
              </button>

              <button type="button" onClick={() => setEditing(true)} className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-300" title={t("editLabel")} aria-label={t("editLabel")}>
                <Pencil className="h-4 w-4"/>
              </button>

              <button type="button" onClick={() => onDelete(q.id)} className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950 dark:hover:text-red-400" title={t("deleteButton")} aria-label={t("deleteButton")}>
                <Trash2 className="h-4 w-4"/>
              </button>
            </div>
          </div>

          <ol className="list-inside list-decimal space-y-1 pl-0.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
            {part2Parsed.points.map((point, i) => (<li key={i} className="break-words">
                {point}
              </li>))}
          </ol>
        </div>) : (<div className="flex items-start gap-2">
          <button type="button" onClick={() => onPractice(q)} className="min-w-0 flex-1 text-left text-sm leading-relaxed text-zinc-800 dark:text-zinc-200">
            <span className="break-words">{q.text}</span>
          </button>

          <div className="flex shrink-0 items-start gap-0.5">
            <button type="button" onClick={() => onPractice(q)} className="rounded-lg p-1.5 text-zinc-400 hover:bg-emerald-50 hover:text-emerald-600 dark:hover:bg-emerald-950 dark:hover:text-emerald-400" title="Practice (voice + AI score)" aria-label="Practice">
              <Mic className="h-4 w-4"/>
            </button>

            <button type="button" onClick={() => setEditing(true)} className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-300" title={t("editLabel")} aria-label={t("editLabel")}>
              <Pencil className="h-4 w-4"/>
            </button>

            <button type="button" onClick={() => onDelete(q.id)} className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950 dark:hover:text-red-400" title={t("deleteButton")} aria-label={t("deleteButton")}>
              <Trash2 className="h-4 w-4"/>
            </button>
          </div>
        </div>)}
    </li>);
}

function TopicQuestionPager({
    part1,
    part2,
    part3,
    onEdited,
    onDelete,
    onPractice,
    t,
}: {
    part1: SpeakingQuestion[];
    part2: SpeakingQuestion[];
    part3: SpeakingQuestion[];
    onEdited: () => void;
    onDelete: (id: string) => void;
    onPractice: (q: SpeakingQuestion) => void;
    t: (k: TranslationKey) => string;
}) {
    const [questionPage, setQuestionPage] = useState(0);
    const partTitle = useCallback(
        (part: SpeakingPart) => {
            if (part === "1")
                return t("speakingPart1");
            if (part === "2")
                return t("speakingPart2CueCard");
            return t("speakingPart3");
        },
        [t],
    );
    const pages = [
        ...part1.map((q, i) => ({
            question: q,
            part: "1" as const,
            partTitle: partTitle("1"),
            indexInPart: i + 1,
            partTotal: part1.length,
        })),
        ...part2.map((q, i) => ({
            question: q,
            part: "2" as const,
            partTitle: partTitle("2"),
            indexInPart: i + 1,
            partTotal: part2.length,
        })),
        ...part3.map((q, i) => ({
            question: q,
            part: "3" as const,
            partTitle: partTitle("3"),
            indexInPart: i + 1,
            partTotal: part3.length,
        })),
    ];
    const totalQuestions = pages.length;
    const current = totalQuestions > 0
        ? pages[Math.min(questionPage, totalQuestions - 1)]!
        : null;
    useEffect(() => {
        if (questionPage >= totalQuestions && totalQuestions > 0) {
            setQuestionPage(totalQuestions - 1);
        }
    }, [questionPage, totalQuestions]);
    if (totalQuestions === 0) {
        return (<div className="flex h-[min(52vh,420px)] min-h-[280px] flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-300 bg-zinc-50/50 p-8 text-center dark:border-zinc-700 dark:bg-zinc-800/50">
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            {t("noQuestionsYetAddBelow")}
          </p>
        </div>);
    }
    if (!current)
        return null;
    const accent = speakingPartAccent(current.part);
    return (<div className="flex h-[min(72vh,640px)] min-h-[480px] flex-col rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:p-6">
      <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-zinc-200 pb-4 dark:border-zinc-700">
        <div className="flex min-w-0 items-center gap-2">
          <span className={`inline-flex shrink-0 rounded-full px-3 py-1 text-sm font-semibold ${accent.badge}`}>
            {current.partTitle}
          </span>
          <span className="truncate text-sm text-zinc-500 dark:text-zinc-400">
            {t("speakingExamRunnerProgress")
                .replace("{current}", String(current.indexInPart))
                .replace("{total}", String(current.partTotal))}
          </span>
        </div>
        <span className="shrink-0 text-xs font-medium text-zinc-500 dark:text-zinc-400">
          {t("speakingExamRunnerProgress")
                .replace("{current}", String(questionPage + 1))
                .replace("{total}", String(totalQuestions))}
        </span>
      </div>
      <article className={`mt-4 flex min-h-0 flex-1 flex-col rounded-xl border ${accent.card}`}>
        <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-6">
          <QuestionItem q={current.question} onEdited={onEdited} onDelete={onDelete} onPractice={onPractice} t={t}/>
        </div>
      </article>
      <div className="mt-4 flex h-11 shrink-0 items-center justify-between gap-3">
        <button type="button" disabled={questionPage <= 0} onClick={() => setQuestionPage((p) => Math.max(0, p - 1))} className="inline-flex h-10 min-w-[7.5rem] items-center justify-center gap-1 rounded-xl border border-zinc-200 bg-white px-3 text-sm font-medium text-zinc-800 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700">
          <ChevronLeft className="h-4 w-4"/>
          {t("previousPage")}
        </button>
        <div className="hidden h-2.5 min-w-[8rem] flex-1 items-center justify-center gap-1.5 sm:flex">
          {pages.map((q, i) => (<button key={q.question.id} type="button" onClick={() => setQuestionPage(i)} title={q.partTitle} className={`h-2.5 w-2.5 shrink-0 rounded-full transition-colors ${i === questionPage
                ? q.part === "2"
                    ? "bg-amber-500"
                    : q.part === "3"
                        ? "bg-violet-500"
                        : "bg-sky-500"
                : "bg-zinc-300 hover:bg-zinc-400 dark:bg-zinc-600 dark:hover:bg-zinc-500"}`} aria-label={t("speakingQuestionN").replace("{n}", String(i + 1))}/>))}
        </div>
        <button type="button" disabled={questionPage >= totalQuestions - 1} onClick={() => setQuestionPage((p) => Math.min(totalQuestions - 1, p + 1))} className="inline-flex h-10 min-w-[7.5rem] items-center justify-center gap-1 rounded-xl border border-zinc-200 bg-white px-3 text-sm font-medium text-zinc-800 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700">
          {t("nextPage")}
          <ChevronRight className="h-4 w-4"/>
        </button>
      </div>
    </div>);
}
export default function IeltsSpeakingTopicPage() {
    const params = useParams();
    const topicId = params.topicId as string;
    const { t } = useI18n();
    const [topic, setTopic] = useState<Topic | null>(null);
    const [part1, setPart1] = useState<SpeakingQuestion[]>([]);
    const [part2, setPart2] = useState<SpeakingQuestion[]>([]);
    const [part3, setPart3] = useState<SpeakingQuestion[]>([]);
    const [loading, setLoading] = useState(true);
    const [practiceQuestion, setPracticeQuestion] = useState<SpeakingQuestion | null>(null);
    const [addModalOpen, setAddModalOpen] = useState(false);
    const [vocabModalOpen, setVocabModalOpen] = useState(false);
    const [vocabCount, setVocabCount] = useState(0);
    async function refresh() {
        if (!topicId)
            return;
        setLoading(true);
        try {
            const [topicData, questions, vocab] = await Promise.all([
                getTopic(topicId),
                getQuestions(topicId),
                getTopicVocab(topicId),
            ]);
            setTopic(topicData);
            setPart1(questions.filter((q) => q.part === "1"));
            setPart2(questions.filter((q) => q.part === "2"));
            setPart3(questions.filter((q) => q.part === "3"));
            setVocabCount(vocab.length);
        }
        finally {
            setLoading(false);
        }
    }
    async function refreshVocabCount() {
        if (!topicId)
            return;
        const v = await getTopicVocab(topicId);
        setVocabCount(v.length);
    }
    useEffect(() => {
        if (topicId)
            void refresh();
    }, [topicId]);
    async function handleDelete(id: string) {
        await deleteQuestion(id);
        await refresh();
    }
    if (!topicId) {
        return (<IeltsPracticePageShell className="p-8">
        <p className="text-zinc-500">{t("invalidTopic")}</p>
        <Link href="/ielts-speaking" className="mt-4 inline-block text-sm text-zinc-600 underline dark:text-zinc-400">
          {t("topics")}
        </Link>
      </IeltsPracticePageShell>);
    }
    if (loading) {
        return (<IeltsPracticePageShell className="p-8">
        <p className="text-zinc-500">{t("loadingDots")}</p>
        <Link href="/ielts-speaking" className="mt-4 inline-block text-sm text-zinc-600 underline dark:text-zinc-400">
          {t("topics")}
        </Link>
      </IeltsPracticePageShell>);
    }
    if (!topic) {
        return (<IeltsPracticePageShell className="p-8">
        <p className="text-zinc-500">{t("topicNotFound")}</p>
        <Link href="/ielts-speaking" className="mt-4 inline-block text-sm text-zinc-600 underline dark:text-zinc-400">
          {t("topics")}
        </Link>
      </IeltsPracticePageShell>);
    }
    return (<IeltsPracticePageShell className="space-y-6">
      {practiceQuestion && (
        <PracticeModal
          question={practiceQuestion}
          topicName={topic?.name}
          onClose={() => setPracticeQuestion(null)}
        />
      )}
      {addModalOpen && (<AddQuestionsModal topicId={topicId} onClose={() => setAddModalOpen(false)} onAdded={() => void refresh()} t={t}/>)}
      <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <Link href="/ielts-speaking" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100">
          <ArrowLeft className="h-4 w-4"/>
          {t("topics")}
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Mic className="h-6 w-6 text-zinc-600 dark:text-zinc-400"/>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              {topic.name}
            </h1>
          </div>
          <button type="button" onClick={() => setAddModalOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700">
            <Plus className="h-4 w-4"/>
            {t("addQuestions")}
          </button>
        </div>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          {t("addEditDeleteQuestionsDesc")}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => setVocabModalOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700">
            <BookOpen className="h-4 w-4"/>
            {t("vocabAndExplanation")} ({vocabCount})
          </button>
        </div>
      </section>

      {vocabModalOpen && (<VocabularyModal topicId={topicId} onClose={() => {
                void refreshVocabCount();
                setVocabModalOpen(false);
            }} t={t}/>)}

      <TopicQuestionPager part1={part1} part2={part2} part3={part3} onEdited={() => void refresh()} onDelete={(qId) => void handleDelete(qId)} onPractice={setPracticeQuestion} t={t}/>
    </IeltsPracticePageShell>);
}
