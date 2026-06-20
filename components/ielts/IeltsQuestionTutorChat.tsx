"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Loader2, MessageSquareText, Send } from "lucide-react";
import { toast } from "react-toastify";
import { useI18n } from "@/components/i18n-provider";
import { authFetch } from "@/lib/auth-context";
import { StudyKitChatMarkdown } from "@/components/study-kit-chat-markdown";
import { ExplanationCard } from "@/components/ielts/explanation/ExplanationCard";
import { useIeltsQuestionTutorContext, useIeltsQuestionTutorBuilder } from "@/components/ielts/IeltsQuestionTutorProvider";
import {
  newIeltsQuestionTutorMsgId,
  type IeltsQuestionTutorChatMsg,
} from "@/lib/ielts-question-tutor-types";
import type { ParsedExplanation } from "@/lib/ielts-explanation/types";

type Props = {
  questionNumber: number;
  className?: string;
  isCorrect?: boolean | null;
  explanation?: ParsedExplanation | null;
  detailedExplanation?: ParsedExplanation | null;
  fallbackAnswer?: string | null;
  compact?: boolean;
  /** Closed trigger sits inline with “Correct: …”; panel still full width when open. */
  inline?: boolean;
};

function hasExplanationBody(data: ParsedExplanation | null | undefined): boolean {
  if (!data) return false;
  return Boolean(
    data.evidenceText?.trim() ||
      data.passageExplanation?.trim() ||
      data.answerExplanation?.trim() ||
      data.reasonForCorrectness?.trim() ||
      data.whyOthersWrong?.trim() ||
      data.raw?.trim(),
  );
}

function pickExplanation(
  basic: ParsedExplanation | null | undefined,
  detailed: ParsedExplanation | null | undefined,
): ParsedExplanation | null {
  if (hasExplanationBody(detailed)) return detailed!;
  if (hasExplanationBody(basic)) return basic!;
  return null;
}

export function IeltsQuestionTutorChat({
  questionNumber,
  className = "",
  isCorrect = null,
  explanation = null,
  detailedExplanation = null,
  fallbackAnswer = null,
  compact = false,
  inline = false,
}: Props) {
  const { t, locale } = useI18n();
  const buildContext = useIeltsQuestionTutorBuilder();
  const tutorContext = useIeltsQuestionTutorContext(questionNumber);
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<IeltsQuestionTutorChatMsg[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const autoPromptSentRef = useRef(false);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, loading, open]);

  useEffect(() => {
    if (open) return;
    autoPromptSentRef.current = false;
  }, [open, questionNumber]);

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      const context = buildContext?.(questionNumber) ?? tutorContext;
      if (!text || loading || !context) return;

      const userMsg: IeltsQuestionTutorChatMsg = {
        id: newIeltsQuestionTutorMsgId(),
        role: "user",
        content: text,
      };

      setInput("");
      setLoading(true);
      const threadForApi = [...messages, userMsg];
      setMessages(threadForApi);

      try {
        const res = await authFetch("/api/ielts-question-tutor", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            context,
            messages: threadForApi.map(({ role, content }) => ({ role, content })),
            locale,
          }),
        });
        const data = (await res.json()) as { reply?: string; error?: string };
        if (!res.ok || !data.reply?.trim()) {
          console.warn("[ielts-tutor]", res.status, data.error ?? "no reply");
          toast.error(data.error?.trim() || t("ieltsTutorChatError"));
          setMessages((prev) =>
            prev.length > 0 && prev[prev.length - 1]?.id === userMsg.id
              ? prev.slice(0, -1)
              : prev,
          );
          return;
        }
        const reply = data.reply.trim();
        setMessages((prev) => [
          ...prev,
          {
            id: newIeltsQuestionTutorMsgId(),
            role: "assistant",
            content: reply,
          },
        ]);
      } catch {
        toast.error(t("ieltsTutorChatError"));
        setMessages((prev) =>
          prev.length > 0 && prev[prev.length - 1]?.id === userMsg.id
            ? prev.slice(0, -1)
            : prev,
        );
      } finally {
        setLoading(false);
      }
    },
    [loading, messages, buildContext, questionNumber, tutorContext, locale, t],
  );

  const buildAutoPrompt = useCallback(() => {
    const context = buildContext?.(questionNumber) ?? tutorContext;
    const userAnswer = context?.userAnswer?.trim();
    const base =
      isCorrect === true
        ? t("ieltsTutorPromptWhyCorrect")
        : t("ieltsTutorPromptWhyWrong");
    const extra =
      userAnswer && userAnswer !== "(blank)"
        ? locale === "vi"
          ? ` Câu trả lời của tôi là "${userAnswer}". Trả lời ngắn gọn, tối đa 4 ý.`
          : ` My answer was "${userAnswer}". Keep it brief — max 4 bullet points.`
        : locale === "vi"
          ? " Trả lời ngắn gọn, tối đa 4 ý."
          : " Keep it brief — max 4 bullet points.";
    return base + extra;
  }, [buildContext, questionNumber, tutorContext, isCorrect, t, locale]);

  useEffect(() => {
    if (!open) return;
    if (autoPromptSentRef.current) return;
    if (loading) return;
    if (messages.length > 0) return;
    // Ensure we have a context; otherwise the endpoint will ask for it.
    const context = buildContext?.(questionNumber) ?? tutorContext;
    if (!context?.passageOrTranscript?.trim() && !context?.questionHint?.trim()) {
      return;
    }
    autoPromptSentRef.current = true;
    void send(buildAutoPrompt());
  }, [
    open,
    loading,
    messages.length,
    buildContext,
    questionNumber,
    tutorContext,
    buildAutoPrompt,
    send,
  ]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void send(input);
  };

  const onComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter") return;
    if (e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    void send(input);
  };

  if (!tutorContext) return null;

  const askLabel =
    isCorrect === true ? t("ieltsTutorAskWhyCorrect") : t("ieltsTutorAskWhy");
  const explanationData = pickExplanation(explanation, detailedExplanation);

  const wrapperClass = inline
    ? open
      ? `ielts-question-tutor mt-1 min-w-0 w-full basis-full ${className}`
      : `ielts-question-tutor contents ${className}`
    : `ielts-question-tutor min-w-0 w-full max-w-full ${compact ? "mt-0.5" : "mt-1.5"} ${compact ? "max-w-md" : ""} ${className}`;

  return (
    <div className={wrapperClass}>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          <MessageSquareText className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {askLabel}
        </button>
      ) : (
        <div className="flex max-h-[26rem] flex-col overflow-hidden rounded-lg border border-zinc-200/90 bg-white shadow-sm dark:border-zinc-700 dark:bg-zinc-900/70">
          <div className="flex items-center justify-between gap-2 border-b border-zinc-100 px-2.5 py-1.5 dark:border-zinc-800">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-200">
              <MessageSquareText className="h-3.5 w-3.5" aria-hidden />
              {t("ieltsTutorChatTitle")}
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="cursor-pointer rounded px-1.5 py-0.5 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              {t("ieltsTutorClose")}
            </button>
          </div>

          <div
            ref={scrollRef}
            className={`min-h-0 flex-1 space-y-2 overflow-y-auto px-2.5 py-2 ${compact ? "text-sm" : ""}`}
          >
            {explanationData ? (
              <div className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-2 dark:border-zinc-700 dark:bg-zinc-800/60">
                <ExplanationCard
                  data={explanationData}
                  fallbackAnswer={fallbackAnswer ?? undefined}
                  className="border-0 shadow-none"
                />
              </div>
            ) : null}

            {messages.map((m) => (
              <div
                key={m.id}
                className={
                  m.role === "user"
                    ? "ml-4 rounded-md bg-white/90 px-2 py-1.5 text-xs leading-relaxed text-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-100"
                    : "mr-1 rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1.5 text-xs leading-relaxed text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-200"
                }
              >
                {m.role === "user" ? (
                  <span className="mb-0.5 block text-[9px] font-semibold uppercase tracking-wide text-zinc-400">
                    {t("studyKitChatYou")}
                  </span>
                ) : null}
                <StudyKitChatMarkdown markdown={m.content} />
              </div>
            ))}

            {loading ? (
              <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                {t("ieltsTutorChatLoading")}
              </div>
            ) : null}
          </div>

          <form
            onSubmit={onSubmit}
            className="flex items-end gap-1.5 border-t border-zinc-100 px-2 py-2 dark:border-zinc-800"
          >
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onComposerKeyDown}
              rows={compact ? 1 : 2}
              placeholder={t("ieltsTutorChatPlaceholder")}
              className="min-h-[2.5rem] flex-1 resize-none rounded-md border border-zinc-200 bg-white px-2 py-1.5 text-xs text-zinc-800 outline-none focus:border-zinc-400 focus:ring-1 focus:ring-zinc-200 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-zinc-500"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md bg-zinc-800 text-white transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-200 dark:text-zinc-900 dark:hover:bg-zinc-100"
              aria-label={t("ieltsTutorSend")}
            >
              <Send className="h-3.5 w-3.5" aria-hidden />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
