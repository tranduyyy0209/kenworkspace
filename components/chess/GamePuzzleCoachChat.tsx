"use client";

import { useCallback, useRef, useState } from "react";
import { Chess } from "chess.js";
import { Loader2, MessageSquare, Send } from "lucide-react";
import { uciToSan } from "@/lib/chess/game-puzzle-lesson";
import type { GamePuzzleAsLibrary } from "@/lib/chess/puzzles-api/game-puzzles-repo";
import { useChessI18n } from "@/hooks/use-chess-i18n";
import { authFetch } from "@/lib/auth-context";

export type GameCoachChatMessage = {
  role: "user" | "assistant";
  content: string;
};

type Props = {
  puzzle: GamePuzzleAsLibrary;
  positionFen: string;
  playerColor: "white" | "black";
  swingSummary: string;
  lessonContext: string;
  lastTriedUci: string | null;
  solved: boolean;
};

const QUICK_PROMPTS = [
  "What should I look for here?",
  "Why is the best move better?",
  "Analyze the move I just tried",
] as const;

function parseMoveFromText(fen: string, text: string): string | null {
  const uciMatch = text.match(/\b([a-h][1-8][a-h][1-8][qrbn]?)\b/i);
  if (uciMatch) return uciMatch[1]!.toLowerCase();

  try {
    const board = new Chess(fen);
    const legal = board.moves({ verbose: true });
    const lower = text.toLowerCase();
    for (const m of legal) {
      if (lower.includes(m.san.toLowerCase())) {
        return m.from + m.to + (m.promotion ?? "");
      }
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function GamePuzzleCoachChat({
  puzzle,
  positionFen,
  playerColor,
  swingSummary,
  lessonContext,
  lastTriedUci,
  solved,
}: Props) {
  const { ct } = useChessI18n();
  const bestUci = puzzle.moves[1] ?? "";
  const playedSan =
    (puzzle.playedUci ? uciToSan(puzzle.fen, puzzle.playedUci) : null) ??
    "your move";
  const bestSan = uciToSan(puzzle.fen, bestUci) ?? bestUci;

  const [messages, setMessages] = useState<GameCoachChatMessage[]>([
    {
      role: "assistant",
      content: [
        swingSummary,
        lessonContext,
        `Ask about another try (e.g. "what if Nf3?") or why ${bestSan} is better.`,
      ].join("\n\n"),
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const sendMessage = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || loading) return;

      const userMsg: GameCoachChatMessage = { role: "user", content: text };
      const nextMessages = [...messages, userMsg];
      setMessages(nextMessages);
      setInput("");
      setLoading(true);

      const hypotheticalUci =
        parseMoveFromText(positionFen, text) ?? lastTriedUci;
      let hypotheticalSan: string | null = null;
      if (hypotheticalUci) {
        hypotheticalSan = uciToSan(positionFen, hypotheticalUci);
      }

      try {
        const res = await authFetch("/api/chess/puzzles/explain", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "game_coach_chat",
            fen: positionFen,
            playedSan,
            bestSan,
            bestUci,
            classification: puzzle.classification,
            swingSummary,
            lessonContext,
            studentColor: playerColor,
            hypotheticalSan,
            hypotheticalUci,
            solved,
            messages: nextMessages.slice(-8),
          }),
        });
        const data = (await res.json()) as { reply?: string; error?: string };
        const reply =
          data.reply?.trim() ||
          data.error ||
          "Coach is unavailable — try again in a moment.";
        setMessages((prev) => [...prev, { role: "assistant", content: reply }]);
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: "Network error — could not reach the coach.",
          },
        ]);
      } finally {
        setLoading(false);
        requestAnimationFrame(() => {
          scrollRef.current?.scrollTo({
            top: scrollRef.current.scrollHeight,
            behavior: "smooth",
          });
        });
      }
    },
    [
      loading,
      messages,
      positionFen,
      playedSan,
      bestSan,
      bestUci,
      puzzle.classification,
      swingSummary,
      lessonContext,
      playerColor,
      lastTriedUci,
      solved,
    ],
  );

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-zinc-200/90 bg-zinc-50/80 dark:border-zinc-700 dark:bg-zinc-800/40">
      <div className="flex items-center gap-1.5 border-b border-zinc-200/70 px-2.5 py-2 dark:border-zinc-700/60">
        <MessageSquare className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
        <span className="text-[11px] font-semibold text-zinc-800 dark:text-zinc-100">
          {ct("chessSolveCoachTitle")}
        </span>
      </div>

      <div
        ref={scrollRef}
        className="max-h-44 space-y-2 overflow-y-auto px-2.5 pb-1 text-[11px] leading-relaxed"
      >
        {messages.map((m, i) => (
          <div
            key={`${m.role}-${i}`}
            className={
              m.role === "user"
                ? "ml-4 rounded-lg border border-emerald-200/60 bg-emerald-50/50 px-2 py-1.5 text-zinc-800 dark:border-emerald-900/40 dark:bg-emerald-950/20 dark:text-zinc-100"
                : "mr-2 rounded-lg border border-zinc-200/80 bg-white px-2 py-1.5 text-zinc-700 dark:border-zinc-600/60 dark:bg-zinc-900/60 dark:text-zinc-200"
            }
          >
            {m.content}
          </div>
        ))}
        {loading ? (
          <div className="flex items-center gap-1 text-zinc-500 dark:text-zinc-400">
            <Loader2 className="h-3 w-3 animate-spin" />
            <span>Thinking…</span>
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-1 px-2.5">
        {QUICK_PROMPTS.map((p) => (
          <button
            key={p}
            type="button"
            disabled={loading}
            onClick={() => void sendMessage(p)}
            className="rounded-full border border-zinc-200 bg-white px-2 py-0.5 text-[10px] font-medium text-zinc-600 transition hover:border-emerald-200/70 hover:bg-emerald-50/50 hover:text-zinc-800 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-900/50 dark:text-zinc-300 dark:hover:border-emerald-900/40 dark:hover:bg-emerald-950/20"
          >
            {p}
          </button>
        ))}
      </div>

      <form
        className="flex gap-1.5 border-t border-zinc-200/70 px-2 py-2 dark:border-zinc-700/60"
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input);
        }}
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={loading}
          placeholder={ct("chessSolveCoachPlaceholder")}
          className="min-w-0 flex-1 rounded-lg border border-zinc-200 bg-white px-2 py-1.5 text-[11px] text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-300/60 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex shrink-0 items-center justify-center rounded-lg bg-emerald-600 px-2.5 py-1.5 text-white transition hover:bg-emerald-700 disabled:opacity-40 dark:bg-emerald-500 dark:hover:bg-emerald-400"
          aria-label="Send"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}
