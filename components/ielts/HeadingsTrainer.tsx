"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, Loader2, XCircle } from "lucide-react";
import { authFetch } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";

type Drill = {
  id: string;
  label: string;
  title: string;
  letter: string;
  paragraph: string;
  headings: { letter: string; text: string }[];
};

type Coach = {
  summary_verdict?: "main_idea" | "partly" | "detail" | "off";
  summary_comment?: string;
  key_sentence?: string;
  why_correct?: string;
  trap?: string;
  better_summary?: string;
};

type Result = { correct: boolean; answer: string; answerText: string; coach: Coach | null };

const DONE_KEY = "headings-trainer-done-v1";
const SCORE_KEY = "headings-trainer-score-v1";

const COPY = {
  en: {
    title: "Matching headings trainer",
    intro: "Read one paragraph, sum up its main idea in 3–8 words, then pick the heading. Summary first, list second, the way you practise it.",
    loading: "Loading a paragraph…",
    loadFailed: "Could not load a paragraph.",
    step1: "1 · Sum up the main idea (3–8 words), before you see the headings",
    summaryPh: "e.g. why the plan failed",
    showList: "Show the headings",
    step2: "2 · Which heading matches your summary?",
    check: "Check",
    checking: "Checking…",
    right: "Right",
    wrong: "Not this one",
    correctIs: "Correct heading:",
    yourSummary: "Your summary",
    verdict: { main_idea: "Main idea ✓", partly: "Partly", detail: "Only a detail", off: "Off the point" },
    keySentence: "The sentence that carries the main idea",
    why: "Why this heading",
    trap: "Why yours looked right",
    better: "A tighter summary",
    next: "Next paragraph",
    score: "{right}/{total} right · {left} of {all} paragraphs still new",
    tooShort: "Write at least 2 words.",
  },
  vi: {
    title: "Luyện Matching headings",
    intro: "Đọc một đoạn, tóm ý chính trong 3–8 chữ, rồi mới chọn heading. Tóm tắt trước, xem danh sách sau, đúng cách bạn đang luyện.",
    loading: "Đang lấy đoạn văn…",
    loadFailed: "Không tải được đoạn văn.",
    step1: "1 · Tóm ý chính (3–8 chữ) trước khi xem danh sách heading",
    summaryPh: "vd. lý do kế hoạch thất bại",
    showList: "Xem danh sách heading",
    step2: "2 · Heading nào khớp với bản tóm tắt của bạn?",
    check: "Kiểm tra",
    checking: "Đang chấm…",
    right: "Đúng",
    wrong: "Chưa đúng",
    correctIs: "Heading đúng:",
    yourSummary: "Bản tóm tắt của bạn",
    verdict: { main_idea: "Bắt đúng ý chính ✓", partly: "Đúng một phần", detail: "Mới là chi tiết", off: "Lệch ý" },
    keySentence: "Câu mang ý chính",
    why: "Vì sao là heading này",
    trap: "Vì sao bạn bị nhầm",
    better: "Tóm tắt gọn hơn",
    next: "Đoạn tiếp theo",
    score: "Đúng {right}/{total} · còn {left}/{all} đoạn chưa làm",
    tooShort: "Viết ít nhất 2 chữ nhé.",
  },
} as const;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function HeadingsTrainer() {
  const { locale } = useI18n();
  const lang = locale === "vi" ? "vi" : "en";
  const c = COPY[lang];
  const [drill, setDrill] = useState<Drill | null>(null);
  const [counts, setCounts] = useState({ total: 0, left: 0 });
  const [loadError, setLoadError] = useState(false);
  const [summary, setSummary] = useState("");
  const [listOpen, setListOpen] = useState(false);
  const [choice, setChoice] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [score, setScore] = useState({ right: 0, total: 0 });
  const [hint, setHint] = useState("");

  const load = useCallback(async () => {
    setDrill(null);
    setLoadError(false);
    setSummary("");
    setListOpen(false);
    setChoice(null);
    setResult(null);
    setHint("");
    const done = readJson<string[]>(DONE_KEY, []);
    try {
      const res = await fetch(`/api/reading/headings-trainer?done=${encodeURIComponent(done.join(","))}`);
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { drill: Drill; total: number; left: number };
      setDrill(data.drill);
      setCounts({ total: data.total, left: data.left });
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    setScore(readJson(SCORE_KEY, { right: 0, total: 0 }));
    void load();
  }, [load]);

  const openList = () => {
    if (summary.trim().split(/\s+/).filter(Boolean).length < 2) {
      setHint(c.tooShort);
      return;
    }
    setHint("");
    setListOpen(true);
  };

  const check = async () => {
    if (!drill || !choice || checking) return;
    setChecking(true);
    try {
      const res = await authFetch("/api/reading/headings-trainer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: drill.id, summary: summary.trim(), choice, locale: lang }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as Result;
      setResult(data);
      const done = new Set(readJson<string[]>(DONE_KEY, []));
      done.add(drill.id);
      localStorage.setItem(DONE_KEY, JSON.stringify([...done]));
      const next = { right: score.right + (data.correct ? 1 : 0), total: score.total + 1 };
      setScore(next);
      localStorage.setItem(SCORE_KEY, JSON.stringify(next));
      setCounts((n) => ({ ...n, left: Math.max(0, n.left - 1) }));
    } catch {
      setHint(c.loadFailed);
    } finally {
      setChecking(false);
    }
  };

  const keySentence = result?.coach?.key_sentence?.trim() ?? "";
  const paragraphView = (() => {
    if (!drill) return null;
    if (!keySentence) return drill.paragraph;
    const at = drill.paragraph.indexOf(keySentence);
    if (at < 0) return drill.paragraph;
    return (
      <>
        {drill.paragraph.slice(0, at)}
        <mark className="rounded bg-amber-100 px-0.5 text-zinc-900 dark:bg-amber-400/25 dark:text-amber-100">{keySentence}</mark>
        {drill.paragraph.slice(at + keySentence.length)}
      </>
    );
  })();

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">{c.title}</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-300">{c.intro}</p>
        {counts.total ? (
          <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
            {c.score
              .replace("{right}", String(score.right))
              .replace("{total}", String(score.total))
              .replace("{left}", String(counts.left))
              .replace("{all}", String(counts.total))}
          </p>
        ) : null}
      </header>

      {loadError ? <p className="text-sm text-rose-600 dark:text-rose-400">{c.loadFailed}</p> : null}
      {!drill && !loadError ? (
        <p className="flex items-center gap-2 text-sm text-zinc-500">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {c.loading}
        </p>
      ) : null}

      {drill ? (
        <>
          <article className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-700 dark:bg-zinc-900">
            <p className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
              {drill.label} · {drill.title.slice(0, 80)}
            </p>
            <p className="mt-3 whitespace-pre-line text-[15px] leading-8 text-zinc-800 dark:text-zinc-100">
              <span className="mr-1 font-bold">{drill.letter}.</span>
              {paragraphView}
            </p>
          </article>

          <section className="space-y-2">
            <label htmlFor="mh-summary" className="block text-sm font-semibold text-zinc-800 dark:text-zinc-100">
              {c.step1}
            </label>
            <input
              id="mh-summary"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              disabled={listOpen}
              maxLength={120}
              placeholder={c.summaryPh}
              className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-sky-400 disabled:opacity-70 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !listOpen) openList();
              }}
            />
            {!listOpen ? (
              <button
                type="button"
                onClick={openList}
                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
              >
                {c.showList} <ArrowRight className="h-4 w-4" aria-hidden />
              </button>
            ) : null}
            {hint ? <p className="text-xs text-rose-600 dark:text-rose-400">{hint}</p> : null}
          </section>

          {listOpen ? (
            <section className="space-y-2">
              <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">{c.step2}</p>
              <div className="grid gap-1.5">
                {drill.headings.map((h) => {
                  const isChoice = choice === h.letter.toLowerCase();
                  const isAnswer = result && result.answer === h.letter.toLowerCase();
                  const tone = result
                    ? isAnswer
                      ? "border-emerald-400 bg-emerald-50 dark:border-emerald-500/60 dark:bg-emerald-500/10"
                      : isChoice
                        ? "border-rose-400 bg-rose-50 dark:border-rose-500/60 dark:bg-rose-500/10"
                        : "border-zinc-200 opacity-60 dark:border-zinc-700"
                    : isChoice
                      ? "border-sky-400 bg-sky-50 dark:border-sky-500/60 dark:bg-sky-500/10"
                      : "border-zinc-200 hover:border-sky-300 dark:border-zinc-700";
                  return (
                    <button
                      key={h.letter}
                      type="button"
                      disabled={Boolean(result)}
                      onClick={() => setChoice(h.letter.toLowerCase())}
                      className={`flex items-start gap-3 rounded-xl border bg-white px-3 py-2 text-left text-sm text-zinc-800 transition dark:bg-zinc-900 dark:text-zinc-100 ${tone}`}
                    >
                      <span className="w-8 shrink-0 font-semibold text-zinc-500">{h.letter}</span>
                      <span>{h.text}</span>
                    </button>
                  );
                })}
              </div>
              {!result ? (
                <button
                  type="button"
                  disabled={!choice || checking}
                  onClick={() => void check()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
                >
                  {checking ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                  {checking ? c.checking : c.check}
                </button>
              ) : null}
            </section>
          ) : null}

          {result ? (
            <section
              className={`space-y-2 rounded-2xl border p-4 text-sm ${
                result.correct
                  ? "border-emerald-200 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-500/10"
                  : "border-rose-200 bg-rose-50/60 dark:border-rose-500/30 dark:bg-rose-500/10"
              }`}
            >
              <p className="flex items-center gap-2 font-semibold text-zinc-900 dark:text-zinc-50">
                {result.correct ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden />
                ) : (
                  <XCircle className="h-5 w-5 text-rose-600" aria-hidden />
                )}
                {result.correct ? c.right : c.wrong}
                {!result.correct ? (
                  <span className="font-normal text-zinc-700 dark:text-zinc-200">
                    {c.correctIs} {result.answer} · {result.answerText}
                  </span>
                ) : null}
              </p>
              {result.coach ? (
                <dl className="space-y-1.5 text-zinc-700 dark:text-zinc-200">
                  <div>
                    <dt className="inline font-semibold">{c.yourSummary}: </dt>
                    <dd className="inline">
                      «{summary.trim()}»
                      {result.coach.summary_verdict ? (
                        <span className="ml-2 rounded-full bg-white/80 px-2 py-0.5 text-xs font-semibold ring-1 ring-zinc-200 dark:bg-zinc-900/60 dark:ring-zinc-700">
                          {c.verdict[result.coach.summary_verdict] ?? result.coach.summary_verdict}
                        </span>
                      ) : null}
                      {result.coach.summary_comment ? <span className="block">{result.coach.summary_comment}</span> : null}
                    </dd>
                  </div>
                  {keySentence ? (
                    <div>
                      <dt className="inline font-semibold">{c.keySentence}: </dt>
                      <dd className="inline italic">“{keySentence}”</dd>
                    </div>
                  ) : null}
                  {result.coach.why_correct ? (
                    <div>
                      <dt className="inline font-semibold">{c.why}: </dt>
                      <dd className="inline">{result.coach.why_correct}</dd>
                    </div>
                  ) : null}
                  {!result.correct && result.coach.trap ? (
                    <div>
                      <dt className="inline font-semibold">{c.trap}: </dt>
                      <dd className="inline">{result.coach.trap}</dd>
                    </div>
                  ) : null}
                  {result.coach.better_summary ? (
                    <div>
                      <dt className="inline font-semibold">{c.better}: </dt>
                      <dd className="inline">«{result.coach.better_summary}»</dd>
                    </div>
                  ) : null}
                </dl>
              ) : null}
              <button
                type="button"
                onClick={() => void load()}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
              >
                {c.next} <ArrowRight className="h-4 w-4" aria-hidden />
              </button>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
