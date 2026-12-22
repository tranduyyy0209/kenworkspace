"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { Loader2, MessageSquareText, Send, X } from "lucide-react";
import { toast } from "react-toastify";
import { useI18n } from "@/components/i18n-provider";
import { authFetch } from "@/lib/auth-context";
import { StudyKitChatMarkdown } from "@/components/study-kit-chat-markdown-lazy";
import { ExplanationCard } from "@/components/ielts/explanation/ExplanationCard";
import { useIeltsQuestionTutorContext, useIeltsQuestionTutorBuilder } from "@/components/ielts/IeltsQuestionTutorProvider";
import {
  newIeltsQuestionTutorMsgId,
  type IeltsQuestionTutorChatMsg,
} from "@/lib/ielts-question-tutor-types";
import type { ParsedExplanation } from "@/lib/ielts-explanation/types";
import { LogMistakeButton } from "@/components/ielts/mistakes/LogMistakeButton";

const TUTOR_OPEN_EVENT = "ielts-question-tutor-open";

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

  // Only one tutor panel at a time: opening one closes the others.
  useEffect(() => {
    const onOtherOpened = (e: Event) => {
      if ((e as CustomEvent<number>).detail !== questionNumber) setOpen(false);
    };
    window.addEventListener(TUTOR_OPEN_EVENT, onOtherOpened);
    return () => window.removeEventListener(TUTOR_OPEN_EVENT, onOtherOpened);
  }, [questionNumber]);

  // Esc closes the (non-modal) panel.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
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
            locale: "vi",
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
    const answered = Boolean(userAnswer && userAnswer !== "(blank)");
    if (isCorrect === true) {
      return `Mình trả lời "${userAnswer}" và đúng. Chỉ mình cách suy ra đáp án này và bẫy mình đã tránh được.`;
    }
    if (!answered) {
      return "Mình để trống câu này. Chỉ mình cách tìm ra đáp án: từ khoá nào trong đề ứng với chỗ nào trong bài, và manh mối nào giúp chốt đáp án.";
    }
    return `Mình trả lời "${userAnswer}" nhưng sai. Vì sao đáp án của mình sai, và bẫy ở đâu?`;
  }, [buildContext, questionNumber, tutorContext, isCorrect]);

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

  const triggerClass = inline
    ? `ielts-question-tutor contents ${className}`
    : `ielts-question-tutor inline-block ${compact ? "mt-0.5" : "mt-1.5"} ${className}`;

  // Docked, non-modal panel on the right (over the questions column) with no
  // backdrop, so the passage/transcript on the left stays readable and
  // scrollable while chatting. Bottom sheet on phones.
  const panel = open ? createPortal(
    <div
      role="dialog"
      aria-label={t("ieltsTutorChatTitle")}
      className="fixed inset-x-2 bottom-2 z-[9999] flex max-h-[60vh] flex-col overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900 sm:inset-x-auto sm:bottom-4 sm:right-4 sm:top-20 sm:max-h-none sm:w-[min(440px,45vw)]"
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between gap-2 border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-700 dark:text-zinc-200">
            <MessageSquareText className="h-4 w-4" aria-hidden />
            {t("ieltsTutorChatTitle")}
          </span>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="cursor-pointer rounded-md p-1 text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
            aria-label={t("ieltsTutorClose")}
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        <div
          ref={scrollRef}
          className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3 text-sm"
        >
          {explanationData ? (
            <div className="rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-800/60">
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
                  ? "ml-6 rounded-md bg-zinc-100 px-3 py-2 text-sm leading-relaxed text-zinc-800 dark:bg-zinc-800 dark:text-zinc-100"
                  : "rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm leading-relaxed text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-200"
              }
            >
              {m.role === "user" ? (
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
                  {t("studyKitChatYou")}
                </span>
              ) : null}
              <StudyKitChatMarkdown markdown={m.content} />
            </div>
          ))}

          {loading ? (
            <div className="flex items-center gap-1.5 text-sm text-zinc-500">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              {t("ieltsTutorChatLoading")}
            </div>
          ) : null}
        </div>

        <form
          onSubmit={onSubmit}
          className="flex items-end gap-2 border-t border-zinc-100 px-4 py-3 dark:border-zinc-800"
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onComposerKeyDown}
            rows={2}
            placeholder={t("ieltsTutorChatPlaceholder")}
            className="min-h-[2.5rem] flex-1 resize-none rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-800 outline-none focus:border-zinc-400 focus:ring-1 focus:ring-zinc-200 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-zinc-500"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md bg-zinc-800 text-white transition hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-zinc-200 dark:text-zinc-900 dark:hover:bg-zinc-100"
            aria-label={t("ieltsTutorSend")}
          >
            <Send className="h-4 w-4" aria-hidden />
          </button>
        </form>
      </div>
    </div>,
    document.body,
  ) : null;


  return (
    <div className={triggerClass}>
      <button
        type="button"
        onClick={() => {
          window.dispatchEvent(new CustomEvent(TUTOR_OPEN_EVENT, { detail: questionNumber }));
          setOpen(true);
        }}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-700 transition hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-200 dark:hover:bg-zinc-800"
      >
        <MessageSquareText className="h-3.5 w-3.5 shrink-0" aria-hidden />
        {askLabel}
      </button>
      {isCorrect !== true ? (
        <span className="ml-1.5 inline-block">
          <LogMistakeButton context={tutorContext} />
        </span>
      ) : null}
      {panel}
    </div>
  );
}
