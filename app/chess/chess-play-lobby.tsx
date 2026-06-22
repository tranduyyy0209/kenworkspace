"use client";

import { useState } from "react";
import { ArrowLeft, Check, Copy, Loader2, Swords, Users } from "lucide-react";
import type { ChessGame } from "@/lib/chess-storage";
import { useChessI18n } from "@/hooks/use-chess-i18n";
import type { ChessTranslationKey } from "@/lib/chess/chess-i18n";
import {
  TIME_CONTROLS,
  TIME_CONTROLS_POPULAR,
  type TimeControl,
} from "./chess-workspace-shared";

const TIME_CONTROL_KEYS: Record<string, ChessTranslationKey> = {
  "Bullet 1+0": "chessBullet_1_0",
  "Blitz 3+2": "chessBlitz_3_2",
  "Blitz 5+0": "chessBlitz_5_0",
  "Rapid 10+0": "chessRapid_10_0",
  Unlimited: "chessUnlimited",
  "Bullet 2+1": "chessBullet_2_1",
  "Blitz 3+0": "chessBlitz_3_0",
  "Rapid 10+5": "chessRapid_10_5",
  "Classical 30+0": "chessClassical_30_0",
};

function timeControlLabel(ct: (k: ChessTranslationKey) => string, t: TimeControl): string {
  const key = TIME_CONTROL_KEYS[t.label];
  return key ? ct(key) : t.label;
}

// ─── Play Lobby ───────────────────────────────────────────────────────────────

export function PlayLobby({ joinCode, setJoinCode, creating, joining, tc, setTc, color, setColor, createdGame, onCreate, onEnterGame, onJoin, onBack }: {
  joinCode: string; setJoinCode: (v: string) => void;
  creating: boolean; joining: boolean;
  tc: TimeControl; setTc: (t: TimeControl) => void;
  color: "white" | "black" | "random"; setColor: (c: "white" | "black" | "random") => void;
  createdGame: ChessGame | null;
  onCreate: () => void;
  onEnterGame: (g: ChessGame) => void;
  onJoin: () => void;
  onBack?: () => void;
}) {
  const { ct } = useChessI18n();
  const [showMore, setShowMore] = useState(false);
  const [copied, setCopied]     = useState(false);

  function copyCode(code: string) {
    navigator.clipboard.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });
  }

  const visibleTCs = showMore ? TIME_CONTROLS : TIME_CONTROLS_POPULAR;

  const COLOR_OPTIONS: { value: "white" | "black" | "random"; label: string; icon: string }[] = [
    { value: "white",  label: ct("chessWhite"),  icon: "♔" },
    { value: "random", label: ct("chessRandom"), icon: "🎲" },
    { value: "black",  label: ct("chessBlack"),  icon: "♚" },
  ];

  const joinReady = joinCode.length >= 4 && !joining;

  return (
    <div className="flex h-full min-h-0 w-full flex-1 items-center justify-center overflow-y-auto bg-zinc-100 dark:bg-[#1e1e1e]">
      <div className="my-auto flex w-full max-w-[640px] flex-col gap-4 px-6 py-8">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="flex w-fit items-center gap-1.5 text-sm font-medium text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
          >
            <ArrowLeft className="h-4 w-4" /> {ct("chessBack")}
          </button>
        )}

        <div
          className="w-full rounded-3xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-700 dark:bg-zinc-900"
          style={{ padding: 32 }}
        >
          {/* Decorative header — same anatomy as Puzzle Rush setup */}
          <div className="text-center">
            <p className="text-4xl" aria-hidden>♟</p>
            <h2 className="mt-1 text-2xl font-bold text-zinc-900 dark:text-zinc-100">{ct("chessLobbyTitle")}</h2>
            <p className="mt-1 text-sm text-zinc-500">
              {ct("chessLobbySubtitle")}
            </p>
          </div>

          {/* ── Time control ── */}
          <div className="mt-6 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">{ct("chessLobbyTimeControl")}</p>
            <div className="flex flex-wrap gap-2">
              {visibleTCs.map((t) => {
                const selected = tc.label === t.label;
                const disabled = !!createdGame;
                return (
                  <button
                    key={t.label}
                    onClick={() => { if (!disabled) setTc(t); }}
                    disabled={disabled && !selected}
                    style={
                      selected
                        ? { backgroundColor: "#769656", borderColor: "#769656" }
                        : undefined
                    }
                    className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                      selected
                        ? "text-white"
                        : disabled
                          ? "border-zinc-200 bg-zinc-50 text-zinc-300 dark:border-zinc-700 dark:bg-zinc-800/50 dark:text-zinc-600"
                          : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    }`}
                  >
                    {timeControlLabel(ct, t)}
                  </button>
                );
              })}
              {!createdGame && (
                <button
                  type="button"
                  onClick={() => setShowMore((s) => !s)}
                  className="rounded-xl border border-dashed border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-500 transition hover:border-zinc-400 hover:text-zinc-700 dark:border-zinc-600 dark:text-zinc-400 dark:hover:text-zinc-200"
                >
                  {showMore ? ct("chessLobbyLess") : ct("chessLobbyMore")}
                </button>
              )}
            </div>
          </div>

          {/* ── Main action area ── */}
          {createdGame ? (
            <div className="mt-6">
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">{ct("chessLobbyRoomCreated")}</p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{ct("chessLobbyShareCode")}</p>
              <div className="mt-3 flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 dark:border-zinc-700 dark:bg-zinc-800">
                <span className="font-mono text-2xl font-bold tracking-[0.2em] text-zinc-900 dark:text-zinc-100">
                  {createdGame.roomCode}
                </span>
                <button onClick={() => copyCode(createdGame.roomCode)}
                  className="flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-700">
                  {copied ? <><Check className="h-3.5 w-3.5 text-emerald-500" /> {ct("chessLobbyCopied")}</> : <><Copy className="h-3.5 w-3.5" /> {ct("chessLobbyCopy")}</>}
                </button>
              </div>
              <button
                onClick={() => onEnterGame(createdGame)}
                style={{ backgroundColor: "#769656" }}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold text-white shadow-sm transition hover:brightness-95"
              >
                <Swords className="h-4 w-4" /> {ct("chessLobbyEnterGame")}
              </button>
            </div>
          ) : (
            <>
              <div className="mt-5 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">{ct("chessLobbyPlayAs")}</p>
                <div className="grid grid-cols-3 gap-2">
                  {COLOR_OPTIONS.map(({ value, label, icon }) => {
                    const selected = color === value;
                    return (
                      <button
                        key={value}
                        onClick={() => setColor(value)}
                        style={
                          selected
                            ? { backgroundColor: "#769656", borderColor: "#769656" }
                            : undefined
                        }
                        className={`flex flex-col items-center rounded-xl border py-3 text-xs font-semibold transition ${
                          selected
                            ? "text-white"
                            : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        }`}
                      >
                        <span className="mb-1 text-lg">{icon}</span>
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                onClick={onCreate}
                disabled={creating}
                style={{ backgroundColor: "#769656" }}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold text-white shadow-sm transition hover:brightness-95 disabled:cursor-not-allowed disabled:brightness-90"
              >
                {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Swords className="h-4 w-4" />}
                {creating ? ct("chessLobbyCreating") : ct("chessLobbyCreateRoom")}
              </button>
            </>
          )}

          {/* ── Join — divider + compact section ── */}
          {!createdGame && (
            <>
              <div className="mt-5 mb-3 flex items-center gap-2">
                <div className="h-px flex-1 bg-zinc-200 dark:bg-zinc-700" />
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">{ct("chessLobbyOrJoin")}</span>
                <div className="h-px flex-1 bg-zinc-200 dark:bg-zinc-700" />
              </div>
              <div className="flex gap-2">
                <input
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase().slice(0, 6))}
                  onKeyDown={(e) => e.key === "Enter" && onJoin()}
                  placeholder={ct("chessLobbyRoomCode")}
                  className="min-w-0 flex-1 rounded-xl border border-zinc-200 bg-white px-3 py-2.5 font-mono text-sm tracking-widest placeholder:font-sans placeholder:text-xs placeholder:tracking-normal dark:border-zinc-700 dark:bg-zinc-900 dark:text-white"
                  maxLength={6}
                />
                <button
                  onClick={onJoin}
                  disabled={!joinReady}
                  style={
                    joinReady
                      ? { backgroundColor: "#769656" }
                      : undefined
                  }
                  className={`flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                    joinReady
                      ? "text-white shadow-sm hover:brightness-95"
                      : "bg-zinc-200 text-zinc-400 cursor-not-allowed dark:bg-zinc-800 dark:text-zinc-600"
                  }`}
                >
                  {joining ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Users className="h-3.5 w-3.5" />}
                  {joining ? ct("chessLobbyJoining") : ct("chessLobbyJoin")}
                </button>
              </div>
            </>
          )}

          {/* Tip */}
          <p className="mt-4 text-center text-xs text-zinc-400 dark:text-zinc-500">
            {ct("chessLobbyTip")}
          </p>
        </div>
      </div>
    </div>
  );
}
