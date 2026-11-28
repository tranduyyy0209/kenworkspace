"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Lightbulb, Loader2, RotateCcw } from "lucide-react";
import { authFetch } from "@/lib/auth-context";
import { resolveTask1ImageForFeedback } from "@/lib/writing-task1-chart/storage";

type Vocab = { phrase: string; meaning?: string };
type Task2Ideas = {
  essayType?: string;
  mustAnswer?: string[];
  stance?: string;
  thesis?: string;
  arguments?: Array<{ point: string; explain?: string; example?: string }>;
  otherSide?: { point?: string; rebuttal?: string };
  vocabulary?: Vocab[];
  pitfall?: string;
};
type Task1Ideas = {
  visualType?: string;
  overview?: string[];
  keyFeatures?: Array<{ feature: string; data?: string }>;
  paragraphPlan?: string[];
  vocabulary?: Vocab[];
  pitfall?: string;
};

const COPY = {
  vi: {
    button: "Gợi ý ý tưởng",
    loading: "Đang nghĩ ý cho đề này…",
    retry: "Gợi ý lại",
    hide: "Ẩn",
    show: "Xem gợi ý",
    error: "Không lấy được gợi ý. Thử lại nhé.",
    mustAnswer: "Đề yêu cầu trả lời",
    stance: "Quan điểm dễ bảo vệ",
    thesis: "Câu thesis mẫu",
    arguments: "Luận điểm",
    example: "Ví dụ",
    otherSide: "Phía ngược lại",
    vocabulary: "Từ vựng theo chủ đề",
    pitfall: "Dễ sai",
    overview: "Overview nên nêu",
    keyFeatures: "Đặc điểm chính",
    plan: "Chia đoạn",
    noImage: "Không đọc được biểu đồ — số liệu cần tự kiểm tra lại.",
  },
  en: {
    button: "Get ideas",
    loading: "Thinking of ideas for this prompt…",
    retry: "Regenerate",
    hide: "Hide",
    show: "Show ideas",
    error: "Could not get ideas. Please try again.",
    mustAnswer: "You must answer",
    stance: "Easy-to-defend position",
    thesis: "Model thesis",
    arguments: "Arguments",
    example: "Example",
    otherSide: "Other side",
    vocabulary: "Topic vocabulary",
    pitfall: "Common pitfall",
    overview: "Overview should say",
    keyFeatures: "Key features",
    plan: "Paragraph plan",
    noImage: "Chart could not be read — double-check the figures yourself.",
  },
} as const;

// Session cache so switching tabs/remounting doesn't re-bill the same prompt.
const cache = new Map<string, { ideas: Task1Ideas | Task2Ideas; usedImage: boolean }>();

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
      {children}
    </p>
  );
}

function VocabList({ items }: { items: Vocab[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((v, i) => (
        <li
          key={i}
          title={v.meaning}
          className="rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-[13px] text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
        >
          {v.phrase}
          {v.meaning ? (
            <span className="ml-1 text-zinc-500 dark:text-zinc-400">— {v.meaning}</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** "Get ideas" helper shown above the essay editor — prompt-specific brainstorming. */
export function WritingIdeasPanel({
  task,
  prompt,
  imageUrl = null,
  locale,
}: {
  task: 1 | 2;
  prompt: string;
  imageUrl?: string | null;
  locale: string;
}) {
  const lang = locale === "vi" ? "vi" : "en";
  const c = COPY[lang];
  const key = `${task}|${lang}|${prompt}`;
  const [data, setData] = useState(() => cache.get(key) ?? null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(true);

  // New prompt (e.g. paging custom prompts) → show that prompt's cached ideas, if any.
  useEffect(() => {
    setData(cache.get(key) ?? null);
    setError(null);
  }, [key]);

  const fetchIdeas = async () => {
    setLoading(true);
    setError(null);
    try {
      const image = task === 1 ? await resolveTask1ImageForFeedback(imageUrl) : null;
      const res = await authFetch("/api/ielts-writing-ideas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ task, prompt, imageUrl: image, locale: lang }),
      });
      const json = (await res.json()) as {
        ideas?: Task1Ideas | Task2Ideas;
        usedImage?: boolean;
        error?: string;
      };
      if (!res.ok || !json.ideas) throw new Error(json.error || c.error);
      const next = { ideas: json.ideas, usedImage: Boolean(json.usedImage) };
      cache.set(key, next);
      setData(next);
      setOpen(true);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : c.error);
    } finally {
      setLoading(false);
    }
  };

  if (!data) {
    return (
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void fetchIdeas()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-sm font-medium text-amber-800 transition hover:bg-amber-100 disabled:opacity-60 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200 dark:hover:bg-amber-900/40"
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Lightbulb className="h-4 w-4" aria-hidden />
          )}
          {loading ? c.loading : c.button}
        </button>
        {error ? <span className="text-sm text-rose-600 dark:text-rose-400">{error}</span> : null}
      </div>
    );
  }

  const t2 = data.ideas as Task2Ideas;
  const t1 = data.ideas as Task1Ideas;

  return (
    <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50/60 dark:border-amber-900/50 dark:bg-amber-950/20">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-800 dark:text-amber-200"
        >
          <Lightbulb className="h-4 w-4" aria-hidden />
          {c.button}
          {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={() => void fetchIdeas()}
          disabled={loading}
          className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-800 disabled:opacity-60 dark:text-zinc-400 dark:hover:text-zinc-200"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
          {c.retry}
        </button>
      </div>
      {error ? <p className="px-3 pb-2 text-sm text-rose-600 dark:text-rose-400">{error}</p> : null}
      {open ? (
        <div className="space-y-3 border-t border-amber-200/70 px-3 py-3 text-sm leading-relaxed text-zinc-800 dark:border-amber-900/40 dark:text-zinc-200">
          {task === 2 ? (
            <>
              {t2.mustAnswer?.length ? (
                <div>
                  <SectionTitle>{c.mustAnswer}</SectionTitle>
                  <ul className="list-disc space-y-0.5 pl-5">
                    {t2.mustAnswer.map((m, i) => <li key={i}>{m}</li>)}
                  </ul>
                </div>
              ) : null}
              {t2.stance ? (
                <div>
                  <SectionTitle>{c.stance}</SectionTitle>
                  <p>{t2.stance}</p>
                  {t2.thesis ? (
                    <p className="mt-1 italic text-zinc-600 dark:text-zinc-400">
                      {c.thesis}: “{t2.thesis}”
                    </p>
                  ) : null}
                </div>
              ) : null}
              {t2.arguments?.length ? (
                <div>
                  <SectionTitle>{c.arguments}</SectionTitle>
                  <ol className="list-decimal space-y-1.5 pl-5">
                    {t2.arguments.map((a, i) => (
                      <li key={i}>
                        <span className="font-medium">{a.point}</span>
                        {a.explain ? <span> — {a.explain}</span> : null}
                        {a.example ? (
                          <span className="block text-zinc-600 dark:text-zinc-400">
                            {c.example}: {a.example}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null}
              {t2.otherSide?.point ? (
                <div>
                  <SectionTitle>{c.otherSide}</SectionTitle>
                  <p>
                    {t2.otherSide.point}
                    {t2.otherSide.rebuttal ? ` → ${t2.otherSide.rebuttal}` : ""}
                  </p>
                </div>
              ) : null}
            </>
          ) : (
            <>
              {task === 1 && !data.usedImage ? (
                <p className="text-xs text-amber-700 dark:text-amber-400">{c.noImage}</p>
              ) : null}
              {t1.overview?.length ? (
                <div>
                  <SectionTitle>{c.overview}</SectionTitle>
                  <ul className="list-disc space-y-0.5 pl-5">
                    {t1.overview.map((o, i) => <li key={i}>{o}</li>)}
                  </ul>
                </div>
              ) : null}
              {t1.keyFeatures?.length ? (
                <div>
                  <SectionTitle>{c.keyFeatures}</SectionTitle>
                  <ul className="list-disc space-y-1 pl-5">
                    {t1.keyFeatures.map((k, i) => (
                      <li key={i}>
                        <span className="font-medium">{k.feature}</span>
                        {k.data ? (
                          <span className="text-zinc-600 dark:text-zinc-400"> — {k.data}</span>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {t1.paragraphPlan?.length ? (
                <div>
                  <SectionTitle>{c.plan}</SectionTitle>
                  <ul className="list-disc space-y-0.5 pl-5">
                    {t1.paragraphPlan.map((p, i) => <li key={i}>{p}</li>)}
                  </ul>
                </div>
              ) : null}
            </>
          )}
          {data.ideas.vocabulary?.length ? (
            <div>
              <SectionTitle>{c.vocabulary}</SectionTitle>
              <VocabList items={data.ideas.vocabulary} />
            </div>
          ) : null}
          {data.ideas.pitfall ? (
            <div>
              <SectionTitle>{c.pitfall}</SectionTitle>
              <p>{data.ideas.pitfall}</p>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
