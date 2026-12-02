"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  Loader2,
  Sparkles,
} from "lucide-react";
import type { SpeakingPart } from "@/lib/ielts-speaking-feedback";
import type { TranslationKey } from "@/lib/i18n";
import {
  PART2_TOPIC_TYPE_LABELS,
  PART2_TOPIC_TYPES,
  inferPart2TopicType,
  pickLocalized,
  type Part2TopicType,
} from "@/lib/speaking-part2-guide";
import {
  defaultMissionsForPart,
  part2Missions,
  readCachedMissions,
  sanitizePart1Missions,
  writeCachedMissions,
  type SpeakingMission,
  type SpeakingMissionEval,
} from "@/lib/speaking-missions";
import { SpeakingTopicVocabHint } from "@/components/ielts-speaking/SpeakingTopicVocabHint";
import { formatGuideQuestionText } from "@/lib/speaking-guide-question";
import dynamic from "next/dynamic";

const SpeakingSampleAnswersPanel = dynamic(
  () =>
    import("@/components/ielts-speaking/SpeakingSampleAnswersPanel").then(
      (m) => ({ default: m.SpeakingSampleAnswersPanel }),
    ),
  { ssr: false },
);

type Props = {
  part: SpeakingPart;
  questionId: string;
  questionText: string;
  topicId?: string;
  locale: "en" | "vi";
  t: (key: TranslationKey) => string;
  /** Prep / speak — reference templates. Results — show auto ticks. */
  mode: "prep" | "results";
  part2Type?: Part2TopicType;
  onPart2TypeChange?: (type: Part2TopicType) => void;
  evaluations?: SpeakingMissionEval[] | null;
  evaluating?: boolean;
  compact?: boolean;
  /** Question shown in page hero — hide duplicate in guide column. */
  hideQuestion?: boolean;
  /** Compact checklist + prominent sample buttons (practice layout). */
  practiceLayout?: boolean;
};

export function SpeakingGuidePanel({
  part,
  questionId,
  questionText,
  topicId,
  locale,
  t,
  mode,
  part2Type: part2TypeProp,
  onPart2TypeChange,
  evaluations,
  evaluating = false,
  compact = false,
  hideQuestion = false,
  practiceLayout = false,
}: Props) {
  const [missions, setMissions] = useState<SpeakingMission[]>(() =>
    defaultMissionsForPart(part, locale),
  );
  const [loadingMissions, setLoadingMissions] = useState(false);
  const [hasAiMissions, setHasAiMissions] = useState(part === "2");
  const [aiRequested, setAiRequested] = useState(false);
  const [aiFailed, setAiFailed] = useState(false);
  const [internalPart2Type, setInternalPart2Type] = useState<Part2TopicType>(
    () => inferPart2TopicType(questionText),
  );
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const part2Type = part2TypeProp ?? internalPart2Type;
  const setPart2Type = onPart2TypeChange ?? setInternalPart2Type;

  // AI framework is opt-in (costs tokens): show cached/default until the user
  // taps "Load AI framework".
  useEffect(() => {
    setAiRequested(false);
    setAiFailed(false);
    if (part === "2") {
      setMissions(part2Missions(part2Type, locale));
      setLoadingMissions(false);
      setHasAiMissions(true);
      return;
    }
    const cached = readCachedMissions(questionId);
    setMissions(
      cached
        ? part === "1"
          ? sanitizePart1Missions(cached)
          : cached
        : defaultMissionsForPart(part, locale),
    );
    setHasAiMissions(Boolean(cached));
    setLoadingMissions(false);
  }, [part, questionId, locale, part2Type]);

  const loadAiMissions = async () => {
    if (part === "2" || loadingMissions) return;
    setAiRequested(true);
    setAiFailed(false);
    setLoadingMissions(true);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const res = await fetch("/api/ielts-speaking/missions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate",
          part,
          questionText,
          locale,
        }),
        signal: controller.signal,
      });
      const data = (await res.json()) as { missions?: SpeakingMission[] };
      if (!res.ok || !data.missions?.length) throw new Error("no_missions");
      const next =
        part === "1" ? sanitizePart1Missions(data.missions) : data.missions;
      setMissions(next);
      setHasAiMissions(true);
      writeCachedMissions(questionId, next);
    } catch {
      setAiFailed(true);
    } finally {
      clearTimeout(timer);
      setLoadingMissions(false);
    }
  };

  useEffect(() => {
    if (part === "2") {
      setMissions(part2Missions(part2Type, locale));
    }
  }, [part, part2Type, locale]);

  const evalById = useMemo(() => {
    const map = new Map<string, SpeakingMissionEval>();
    for (const e of evaluations ?? []) {
      map.set(e.id, e);
    }
    return map;
  }, [evaluations]);

  const coveredCount = useMemo(() => {
    if (mode !== "results" || !evaluations?.length) return 0;
    return evaluations.filter((e) => e.covered).length;
  }, [mode, evaluations]);

  useEffect(() => {
    setExpandedIds(new Set());
  }, [questionId]);

  const guideQuestion = formatGuideQuestionText(questionText, part);

  return (
    <div className={`flex min-h-0 flex-col ${compact ? "" : "h-full"}`}>
      {!hideQuestion ? (
        <div className="mb-3 shrink-0 rounded-xl border border-zinc-200 bg-white px-3.5 py-3 dark:border-zinc-700 dark:bg-zinc-900">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            {t("speakingGuideQuestionLabel")}
          </p>
          <p className="mt-1 text-sm font-semibold leading-snug text-zinc-900 dark:text-zinc-50">
            {guideQuestion}
          </p>
        </div>
      ) : null}

      <div className="mb-2 shrink-0">
        <h3 className={`font-semibold text-zinc-800 dark:text-zinc-100 ${practiceLayout ? "text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400" : "text-sm"}`}>
          {practiceLayout ? t("speakingGuideFramework") : t("speakingGuidePanelTitle")}
        </h3>
        {mode !== "prep" ? (
          <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
            {evaluating
              ? t("speakingGuideEvaluating")
              : t("speakingGuideResultsHint")
                  .replace("{covered}", String(coveredCount))
                  .replace("{total}", String(missions.length))}
          </p>
        ) : null}
      </div>

      {!hasAiMissions && mode === "prep" ? (
        <div className="mb-3 shrink-0">
          <button
            type="button"
            onClick={() => void loadAiMissions()}
            disabled={loadingMissions}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {loadingMissions ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            ) : (
              <Sparkles className="h-3.5 w-3.5" aria-hidden />
            )}
            {aiFailed ? t("speakingGuideLoadAiRetry") : t("speakingGuideLoadAi")}
          </button>
          {aiFailed ? (
            <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">
              {t("speakingGuideLoadAiFailed")}
            </p>
          ) : null}
        </div>
      ) : null}

      {part === "2" && mode === "prep" ? (
        <div className="mb-3 shrink-0">
          <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            {t("speakingGuideTypePick")}
          </p>
          <div className="flex flex-wrap gap-1.5">
            {PART2_TOPIC_TYPES.map((type) => {
              const selected = part2Type === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => setPart2Type(type)}
                  className={`rounded-lg border px-2 py-1 text-left text-[11px] leading-snug transition ${
                    selected
                      ? "border-zinc-800 bg-zinc-900 font-semibold text-white dark:border-zinc-200 dark:bg-zinc-100 dark:text-zinc-900"
                      : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  }`}
                >
                  {pickLocalized(PART2_TOPIC_TYPE_LABELS[type], locale)}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {(
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1">
          <div className="space-y-2">
            {missions.map((mission) => {
            const evalRow = evalById.get(mission.id);
            const covered = mode === "results" && Boolean(evalRow?.covered);
            const expanded = expandedIds.has(mission.id);
            return (
              <div
                key={mission.id}
                className={`overflow-hidden rounded-lg ${
                  covered
                    ? "bg-emerald-50/60 dark:bg-emerald-950/20"
                    : "bg-zinc-50/80 dark:bg-zinc-900/40"
                }`}
              >
                <div
                  className={`flex items-start gap-2 px-2 py-2 ${
                    covered
                      ? "border-l-[3px] border-l-emerald-500 pl-[calc(0.5rem-3px)]"
                      : "border-l-[3px] border-l-zinc-300 pl-[calc(0.5rem-3px)] dark:border-l-zinc-600"
                  }`}
                >
                  {mode === "results" && covered ? (
                    <Check
                      className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                      aria-hidden
                    />
                  ) : mode === "results" && !covered ? (
                    <span className="mt-0.5 inline-block h-4 w-4 shrink-0 rounded-full border-2 border-zinc-300 dark:border-zinc-600" />
                  ) : (
                    <span className="mt-0.5 inline-block h-4 w-4 shrink-0 rounded-full border-2 border-zinc-300 dark:border-zinc-600" />
                  )}
                  <button
                    type="button"
                    onClick={() => toggleExpanded(mission.id)}
                    className="flex min-w-0 flex-1 items-start gap-2 text-left"
                    aria-expanded={expanded}
                  >
                    <span
                      className={`min-w-0 flex-1 font-medium leading-snug ${
                        practiceLayout ? "text-sm" : "text-base"
                      } ${
                        covered
                          ? "text-emerald-800 dark:text-emerald-300"
                          : "text-zinc-800 dark:text-zinc-100"
                      }`}
                    >
                      {mission.label}
                    </span>
                    <ChevronDown
                      className={`mt-0.5 h-4 w-4 shrink-0 text-zinc-400 transition ${expanded ? "rotate-180" : ""}`}
                      aria-hidden
                    />
                  </button>
                </div>
                {expanded ? (
                  <div className="border-t border-zinc-200/60 px-2 pb-2.5 pt-2 dark:border-zinc-800/80">
                    {mission.template ? (
                      <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                        {mission.template}
                      </p>
                    ) : (
                      <p className="text-sm text-zinc-500 dark:text-zinc-400">
                        {t("speakingGuideMissionGeneric").replace(
                          "{label}",
                          mission.label.toLowerCase(),
                        )}
                      </p>
                    )}
                    {mode === "results" &&
                    evalRow &&
                    !evalRow.covered &&
                    evalRow.hint ? (
                      <p className="mt-2 text-sm text-amber-800 dark:text-amber-200">
                        {evalRow.hint}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
          </div>

          <SpeakingTopicVocabHint
            aiEnabled={aiRequested}
            part={part}
            questionId={questionId}
            questionText={questionText}
            topicId={topicId}
            locale={locale}
            t={t}
          />

          {mode === "prep" ? (
            <SpeakingSampleAnswersPanel
              part={part}
              questionId={questionId}
              questionText={questionText}
              locale={locale}
              t={t}
              prominent={practiceLayout}
            />
          ) : null}
        </div>
      )}

    </div>
  );
}

export async function evaluateSpeakingMissions(input: {
  part: SpeakingPart;
  questionText: string;
  transcript: string;
  missions: SpeakingMission[];
  locale: "en" | "vi";
  part2Type?: Part2TopicType;
}): Promise<SpeakingMissionEval[]> {
  const res = await fetch("/api/ielts-speaking/missions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "evaluate",
      part: input.part,
      questionText: input.questionText,
      transcript: input.transcript,
      locale: input.locale,
      part2Type: input.part2Type,
      missions: input.missions,
    }),
  });
  const data = (await res.json()) as { evaluations?: SpeakingMissionEval[] };
  return data.evaluations ?? [];
}
