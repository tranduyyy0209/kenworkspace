"use client";

import type { CamMockConversationTurn } from "@/lib/speaking-cam-mock-session";
import { formatBandDisplay } from "@/lib/ielts-speaking-mock-score";
import { useI18n } from "@/components/i18n-provider";
import { speakingPartAccent } from "@/components/ielts-speaking/speaking-part-accent";

function TurnBubble({ turn }: { turn: CamMockConversationTurn }) {
  const isExaminer = turn.role === "examiner";
  return (
    <div
      className={`flex ${isExaminer ? "justify-start" : "ml-auto justify-end"} max-w-[92%]`}
    >
      <div
        className={`rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm ${
          isExaminer
            ? "rounded-tl-md border border-zinc-200/90 bg-white text-zinc-800 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
            : "rounded-tr-md border border-amber-200/90 bg-amber-50/95 text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/35 dark:text-amber-100"
        }`}
      >
        <p className="text-[10px] font-semibold uppercase tracking-wide opacity-70">
          {turn.label}
        </p>
        <p className="mt-1 whitespace-pre-wrap">{turn.text}</p>
        {turn.audioUrl ? (
          <audio
            controls
            src={turn.audioUrl}
            className="mt-2 w-full max-w-sm"
            preload="metadata"
          />
        ) : null}
      </div>
    </div>
  );
}

export function SpeakingCamMockReview({
  title,
  conversation,
  overallBand,
  completedAt,
  audioUrl,
  backfilled,
  audioParts,
  embedded = false,
  conversationOnly = false,
  hideSectionTitle = false,
}: {
  title: string;
  conversation: CamMockConversationTurn[];
  overallBand: number | null;
  completedAt: string | null;
  audioUrl: string | null;
  backfilled?: boolean;
  audioParts?: { turnId: string; label: string; audioUrl: string | null }[];
  /** Inside history modal — no outer page margin. */
  embedded?: boolean;
  /** Full mock history: conversation + merged audio only (no per-question clip list). */
  conversationOnly?: boolean;
  /** History modal supplies the section heading. */
  hideSectionTitle?: boolean;
}) {
  const { t } = useI18n();
  const hasPartAudio =
    (audioParts?.some((p) => p.audioUrl) ?? false) ||
    conversation.some((turn) => turn.audioUrl);

  const turnsForDisplay = conversationOnly
    ? conversation.map((turn) => {
        if (turn.audioUrl) return turn;
        const part = audioParts?.find((p) => p.turnId === turn.id && p.audioUrl);
        return part ? { ...turn, audioUrl: part.audioUrl } : turn;
      })
    : conversation;

  if (turnsForDisplay.length === 0 && !audioUrl && !hasPartAudio) return null;

  return (
    <section
      className={
        embedded
          ? "rounded-xl border border-emerald-200/80 bg-gradient-to-b from-emerald-50/80 to-white p-4 dark:border-emerald-900/50 dark:from-emerald-950/30 dark:to-zinc-900"
          : "mb-4 rounded-2xl border border-emerald-200/80 bg-gradient-to-b from-emerald-50/80 to-white p-5 shadow-sm dark:border-emerald-900/50 dark:from-emerald-950/30 dark:to-zinc-900"
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {!hideSectionTitle ? (
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800/80 dark:text-emerald-300/90">
              {t("speakingCamMockSessionTitle")}
            </p>
          ) : null}
          <h2 className={`text-base font-semibold text-zinc-900 dark:text-zinc-100 ${hideSectionTitle ? "" : "mt-1"}`}>
            {title}
          </h2>
          {completedAt ? (
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              {new Date(completedAt).toLocaleString()}
            </p>
          ) : backfilled ? (
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              {t("speakingCamMockBackfillHint")}
            </p>
          ) : null}
        </div>
        {overallBand != null ? (
          <div className="rounded-xl border border-amber-300/60 bg-amber-50/90 px-4 py-2 text-center dark:border-amber-700/50 dark:bg-amber-950/40">
            <p className="text-[10px] font-semibold uppercase text-amber-800/80 dark:text-amber-300/90">
              {t("speakingMockOverallBand")}
            </p>
            <p className="font-mono text-2xl font-bold tabular-nums text-amber-900 dark:text-amber-100">
              {formatBandDisplay(overallBand)}
            </p>
          </div>
        ) : null}
      </div>

      {audioUrl ? (
        <div className="mt-4 rounded-xl border border-zinc-200/80 bg-white/80 p-4 dark:border-zinc-700 dark:bg-zinc-900/60">
          <p className="mb-2 text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {t("speakingCamMockFullAudio")}
          </p>
          <audio controls src={audioUrl} className="w-full" preload="metadata" />
        </div>
      ) : hasPartAudio && !conversationOnly ? (
        <div className="mt-4 rounded-xl border border-zinc-200/80 bg-white/80 p-4 dark:border-zinc-700 dark:bg-zinc-900/60">
          <p className="mb-2 text-xs font-medium text-zinc-600 dark:text-zinc-400">
            {t("speakingCamMockPerAnswerAudio")}
          </p>
          <p className="mb-3 text-xs text-zinc-500 dark:text-zinc-400">
            {t("speakingCamMockPerAnswerAudioHint")}
          </p>
          <ul className="space-y-2">
            {(audioParts ?? [])
              .filter((p) => p.audioUrl)
              .map((p) => (
                <li key={p.turnId}>
                  <p className="mb-1 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    {p.label}
                  </p>
                  <audio
                    controls
                    src={p.audioUrl!}
                    className="w-full"
                    preload="metadata"
                  />
                </li>
              ))}
          </ul>
        </div>
      ) : null}

      {conversation.length > 0 ? (
        <div className="mt-4 max-h-[min(52vh,28rem)] overflow-y-auto rounded-xl border border-zinc-200/80 bg-white/70 px-3 py-4 dark:border-zinc-700 dark:bg-zinc-900/50">
          <p className="mb-3 text-xs font-semibold text-zinc-600 dark:text-zinc-400">
            {t("speakingCamMockConversation")}
          </p>
          <div className="flex flex-col gap-3">
            {turnsForDisplay.map((turn) => {
              const accent = speakingPartAccent(turn.part);
              void accent;
              return <TurnBubble key={turn.id} turn={turn} />;
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
}
