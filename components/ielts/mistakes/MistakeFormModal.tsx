"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "react-toastify";
import { authFetch } from "@/lib/auth-context";
import { IELTS_MISTAKE_RULES, type IeltsMistakeCategory } from "@/lib/ielts-mistakes/rules";
import { formatQuestionInput, parseQuestionNumbers } from "@/lib/ielts-mistakes/parse";
import {
  IELTS_MISTAKE_SKILLS,
  IELTS_MISTAKE_SKILL_LABELS,
  cambridgeNumberOf,
  partForQuestion,
  testNumberOf,
  type IeltsMistake,
  type IeltsMistakeSkill,
} from "@/lib/ielts-mistakes/types";
import type { MistakeInput } from "@/components/ielts/mistakes/use-ielts-mistakes";
import {
  AutoTextarea,
  ModalShell,
  btnPrimary,
  btnSecondary,
  inputClass,
  labelClass,
} from "@/components/ielts/mistakes/mistake-ui";
import { useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";

export type MistakePrefill = {
  skill: IeltsMistakeSkill;
  setId: string | null;
  testId: string | null;
  questionNumbers: number[];
  userAnswer?: string;
};

type Props = {
  /** Edit this mistake; otherwise create a new one (optionally prefilled). */
  mistake?: IeltsMistake | null;
  prefill?: MistakePrefill | null;
  /** Ask the AI for a suggestion as soon as the form opens (used from the test review). */
  autoSuggest?: boolean;
  source?: "manual" | "review";
  onClose: () => void;
  onSave: (input: MistakeInput) => Promise<unknown>;
};

const CAMS = Array.from({ length: 12 }, (_, i) => 10 + i);
const TESTS = [1, 2, 3, 4];

const segBtn = (active: boolean) =>
  `cursor-pointer rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
    active
      ? "bg-white text-rose-700 shadow-sm ring-1 ring-rose-200 dark:bg-zinc-800 dark:text-rose-200 dark:ring-rose-500/30"
      : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
  }`;

function needsQuestion(skill: IeltsMistakeSkill) {
  return skill === "reading" || skill === "listening";
}

export function MistakeFormModal({
  mistake,
  prefill,
  autoSuggest = false,
  source = "manual",
  onClose,
  onSave,
}: Props) {
  const { t, locale, rule, category: categoryName, errorText } = useMistakesT();
  const start = mistake ?? prefill ?? null;
  const [skill, setSkill] = useState<IeltsMistakeSkill>(start?.skill ?? "reading");
  const [cam, setCam] = useState<number | "">(cambridgeNumberOf(start?.setId ?? null) ?? "");
  const [test, setTest] = useState<number | "">(testNumberOf(start?.testId ?? null) ?? "");
  const [questionsText, setQuestionsText] = useState(formatQuestionInput(start?.questionNumbers ?? []));
  const [partOverride, setPartOverride] = useState<number | "">(mistake?.part ?? "");
  const [userAnswer, setUserAnswer] = useState(mistake?.userAnswer ?? prefill?.userAnswer ?? "");
  const [category, setCategory] = useState<IeltsMistakeCategory | "">(mistake?.category ?? "");
  const [note, setNote] = useState(mistake?.note ?? "");
  const [fix, setFix] = useState(mistake?.fix ?? "");
  const [targetWord, setTargetWord] = useState(mistake?.targetWord ?? "");
  const [cardFront, setCardFront] = useState("");
  const [cardBack, setCardBack] = useState("");
  const [saving, setSaving] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const autoSuggested = useRef(false);

  const questionNumbers = useMemo(() => parseQuestionNumbers(questionsText), [questionsText]);
  const autoPart = questionNumbers[0] ? partForQuestion(skill, questionNumbers[0]) : null;
  const part = autoPart ?? (partOverride === "" ? null : partOverride);
  const setId = cam === "" ? null : `cambridge-${cam}`;
  const testId = cam === "" || test === "" ? null : `test-${test}`;
  const isCardCategory = category === "paraphrase" || category === "vocab";
  const isEdit = Boolean(mistake);

  const suggest = useCallback(async () => {
    setSuggesting(true);
    try {
      const res = await authFetch("/api/ielts-mistakes/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skill, setId, testId, questionNumbers, userAnswer, note, locale }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        code?: string;
        category?: IeltsMistakeCategory;
        note?: string;
        fix?: string;
        card?: { front: string; back: string } | null;
        targetWord?: string;
      };
      if (!res.ok) {
        toast.error(errorText(data.code ?? "", "aiFailed"));
        return;
      }
      if (data.category) setCategory(data.category);
      if (data.note) setNote((cur) => (cur.trim() ? cur : data.note!));
      if (data.fix) setFix(data.fix);
      if (data.card) {
        setCardFront(data.card.front);
        setCardBack(data.card.back);
      }
      if (data.targetWord) setTargetWord(data.targetWord);
    } catch {
      toast.error(t("aiFailed"));
    } finally {
      setSuggesting(false);
    }
  }, [skill, setId, testId, questionNumbers, userAnswer, note, locale, t, errorText]);

  useEffect(() => {
    if (!autoSuggest || autoSuggested.current) return;
    if (!setId || !testId || questionNumbers.length === 0) return;
    autoSuggested.current = true;
    void suggest();
  }, [autoSuggest, setId, testId, questionNumbers.length, suggest]);

  const canSuggest =
    !suggesting && ((needsQuestion(skill) && Boolean(testId) && questionNumbers.length > 0) || note.trim().length > 3);

  const problems: string[] = [];
  if (!category) problems.push(t("needCategory"));
  if (isCardCategory) {
    if (!isEdit && !cardFront.trim() && !note.trim()) problems.push(t("needCard"));
  } else if (!fix.trim()) {
    problems.push(t("needFix"));
  }

  const save = async () => {
    if (problems.length > 0 || !category) {
      toast.info(problems[0]);
      return;
    }
    setSaving(true);
    try {
      await onSave({
        skill,
        setId,
        testId,
        part,
        questionNumbers,
        category,
        note: note.trim(),
        fix: fix.trim(),
        userAnswer: userAnswer.trim(),
        targetWord: category === "final-check" ? targetWord.trim() : "",
        source,
        card:
          !isEdit && isCardCategory && cardFront.trim()
            ? { front: cardFront.trim(), back: cardBack.trim() }
            : null,
      });
      toast.success(isEdit ? t("saved") : t("savedToLog"));
      onClose();
    } catch (e) {
      toast.error(errorText(e, "saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title={isEdit ? t("formEditTitle") : t("formNewTitle")}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={btnSecondary} onClick={onClose}>
            {t("cancel")}
          </button>
          <button type="button" className={btnPrimary} onClick={() => void save()} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            {t("save")}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Where */}
        <div className="space-y-3 rounded-xl border border-zinc-100 bg-zinc-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950/40">
          <div className="inline-flex flex-wrap gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-800/70">
            {IELTS_MISTAKE_SKILLS.map((s) => (
              <button key={s} type="button" className={segBtn(skill === s)} onClick={() => setSkill(s)}>
                {IELTS_MISTAKE_SKILL_LABELS[s]}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="block">
              <span className={labelClass}>Cambridge</span>
              <select
                className={inputClass}
                value={cam}
                onChange={(e) => setCam(e.target.value === "" ? "" : Number(e.target.value))}
              >
                <option value="">{t("unknown")}</option>
                {CAMS.map((c) => (
                  <option key={c} value={c}>
                    Cam {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className={labelClass}>Test</span>
              <select
                className={inputClass}
                value={test}
                disabled={cam === ""}
                onChange={(e) => setTest(e.target.value === "" ? "" : Number(e.target.value))}
              >
                <option value="">–</option>
                {TESTS.map((t) => (
                  <option key={t} value={t}>
                    Test {t}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className={labelClass}>{t("questionNo")}</span>
              <input
                className={inputClass}
                value={questionsText}
                onChange={(e) => setQuestionsText(e.target.value)}
                placeholder={t("questionPlaceholder")}
                inputMode="numeric"
              />
            </label>
            <label className="block">
              <span className={labelClass}>Part</span>
              {autoPart ? (
                <div className="flex h-[38px] items-center px-1 text-sm text-zinc-600 dark:text-zinc-300">
                  Part {autoPart}
                </div>
              ) : (
                <select
                  className={inputClass}
                  value={partOverride}
                  onChange={(e) => setPartOverride(e.target.value === "" ? "" : Number(e.target.value))}
                >
                  <option value="">–</option>
                  {[1, 2, 3, 4].map((p) => (
                    <option key={p} value={p}>
                      Part {p}
                    </option>
                  ))}
                </select>
              )}
            </label>
          </div>
          {needsQuestion(skill) ? (
            <label className="block">
              <span className={labelClass}>{t("myAnswer")}</span>
              <input
                className={inputClass}
                value={userAnswer}
                onChange={(e) => setUserAnswer(e.target.value)}
                placeholder={t("myAnswerPlaceholder")}
              />
            </label>
          ) : null}
        </div>

        {/* AI */}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={btnSecondary} onClick={() => void suggest()} disabled={!canSuggest}>
            {suggesting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Sparkles className="h-4 w-4 text-rose-500" aria-hidden />
            )}
            {suggesting ? t("aiThinking") : t("aiSuggest")}
          </button>
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            {t("aiHint")}
          </span>
        </div>

        {/* What */}
        <label className="block">
          <span className={labelClass}>{t("whatType")}</span>
          <select
            className={inputClass}
            value={category}
            onChange={(e) => setCategory(e.target.value as IeltsMistakeCategory)}
          >
            <option value="">{t("choose")}</option>
            <optgroup label={t("groupRules")}>
              {IELTS_MISTAKE_RULES.map((r, i) => (
                <option key={r.id} value={r.id}>
                  {i + 1}. {rule(r).title}
                </option>
              ))}
            </optgroup>
            <optgroup label={t("groupWords")}>
              <option value="paraphrase">{t("paraphraseOption", { label: categoryName("paraphrase") })}</option>
              <option value="vocab">{t("vocabOption", { label: categoryName("vocab") })}</option>
            </optgroup>
            <option value="other">{categoryName("other")}</option>
          </select>
        </label>

        <label className="block">
          <span className={labelClass}>{t("whatHappened")}</span>
          <AutoTextarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t("whatHappenedPlaceholder")}
          />
        </label>

        <label className="block">
          <span className={labelClass}>
            {t("whatNext")}{" "}
            {isCardCategory ? <span className="font-normal text-zinc-400">{t("optional")}</span> : null}
          </span>
          <AutoTextarea
            value={fix}
            onChange={(e) => setFix(e.target.value)}
            placeholder={t("whatNextPlaceholder")}
          />
        </label>

        {category === "final-check" ? (
          <label className="block">
            <span className={labelClass}>{t("targetWord")}</span>
            <input
              className={inputClass}
              value={targetWord}
              onChange={(e) => setTargetWord(e.target.value)}
              placeholder={t("targetWordPlaceholder")}
            />
          </label>
        ) : null}

        {isCardCategory && !isEdit ? (
          <div className="rounded-xl border border-sky-100 bg-sky-50/60 p-3 dark:border-sky-500/20 dark:bg-sky-500/5">
            <p className="mb-2 text-xs font-semibold text-sky-800 dark:text-sky-200">
              {t("cardBoxTitle")}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block">
                <span className={labelClass}>{t("cardFront")}</span>
                <AutoTextarea
                  value={cardFront}
                  onChange={(e) => setCardFront(e.target.value)}
                  placeholder={category === "vocab" ? t("cardFrontVocabPlaceholder") : t("cardFrontParaPlaceholder")}
                />
              </label>
              <label className="block">
                <span className={labelClass}>{t("cardBack")}</span>
                <AutoTextarea
                  value={cardBack}
                  onChange={(e) => setCardBack(e.target.value)}
                  placeholder={category === "vocab" ? t("cardBackVocabPlaceholder") : t("cardBackParaPlaceholder")}
                />
              </label>
            </div>
          </div>
        ) : null}
      </div>
    </ModalShell>
  );
}
