"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  Loader2,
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
}: Props) {
  const [missions, setMissions] = useState<SpeakingMission[]>(() =>
    defaultMissionsForPart(part, locale),
  );
  const [loadingMissions, setLoadingMissions] = useState(part !== "2");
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

  useEffect(() => {
    if (part === "2") {
      setMissions(part2Missions(part2Type, locale));
      setLoadingMissions(false);
      return;
    }

    const cached = readCachedMissions(questionId);
    if (cached) {
      setMissions(cached);
      setLoadingMissions(false);
      return;
    }

    let cancelled = false;
    setLoadingMissions(true);
    void (async () => {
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
        });
        const data = (await res.json()) as {
          missions?: SpeakingMission[];
        };
        if (cancelled) return;
        const next =
          data.missions?.length && data.missions.length > 0
            ? data.missions
            : defaultMissionsForPart(part, locale);
        setMissions(next);
        writeCachedMissions(questionId, next);
      } catch {
        if (!cancelled) {
          setMissions(defaultMissionsForPart(part, locale));
        }
      } finally {
        if (!cancelled) setLoadingMissions(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [part, questionId, questionText, locale, part2Type]);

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

  useEffect(() => {
    if (mode === "prep" && missions.length > 0) {
      setExpandedIds(new Set(missions.map((m) => m.id)));
    }
  }, [mode, questionId, missions]);

  const guideQuestion = formatGuideQuestionText(questionText, part);

  return (
    <div className={`flex min-h-0 flex-col ${compact ? "" : "h-full"}`}>
      <div className="mb-3 shrink-0 rounded-xl border border-zinc-200 bg-white px-3.5 py-3 dark:border-zinc-700 dark:bg-zinc-900">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
          {t("speakingGuideQuestionLabel")}
        </p>
        <p className="mt-1 text-sm font-semibold leading-snug text-zinc-900 dark:text-zinc-50">
          {guideQuestion}
        </p>
      </div>

      <div className="mb-2 shrink-0">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
          {t("speakingGuidePanelTitle")}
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

      {loadingMissions ? (
        <div className="flex flex-1 items-center justify-center py-8">
          <Loader2 className="h-5 w-5 animate-spin text-zinc-400" />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1">
          <div className="space-y-2">
            {missions.map((mission) => {
            const evalRow = evalById.get(mission.id);
            const covered = mode === "results" && Boolean(evalRow?.covered);
            const expanded = expandedIds.has(mission.id);
            return (
              <div
                key={mission.id}
                className={`overflow-hidden rounded-xl border bg-white dark:bg-zinc-900 ${
                  covered
                    ? "border-emerald-200 dark:border-emerald-900/60"
                    : "border-zinc-200 dark:border-zinc-700"
                }`}
              >
                {mode === "prep" ? (
                  <button
                    type="button"
                    onClick={() => toggleExpanded(mission.id)}
                    className="flex w-full items-start gap-2 border-l-[3px] border-l-zinc-300 px-3 py-2.5 text-left pl-[calc(0.75rem-3px)] dark:border-l-zinc-600"
                    aria-expanded={expanded}
                  >
                    <span className="min-w-0 flex-1 text-sm font-medium leading-snug text-zinc-800 dark:text-zinc-100">
                      {mission.label}
                    </span>
                    <ChevronDown
                      className={`mt-0.5 h-4 w-4 shrink-0 text-zinc-400 transition ${expanded ? "rotate-180" : ""}`}
                      aria-hidden
                    />
                  </button>
                ) : (
                  <div
                    className={`flex items-start gap-2 px-3 py-2.5 ${
                      covered
                        ? "border-l-[3px] border-l-emerald-500 pl-[calc(0.75rem-3px)]"
                        : "border-l-[3px] border-l-zinc-300 pl-[calc(0.75rem-3px)] dark:border-l-zinc-600"
                    }`}
                  >
                    {covered ? (
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                        aria-hidden
                      />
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
                        className={`min-w-0 flex-1 text-sm font-medium leading-snug ${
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
                )}
                {expanded ? (
                  <div className="border-t border-zinc-100 px-3 pb-3 pt-2 dark:border-zinc-800">
                    {mission.template ? (
                      <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                        {mission.template}
                      </p>
                    ) : (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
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
                      <p className="mt-2 text-xs text-amber-800 dark:text-amber-200">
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
