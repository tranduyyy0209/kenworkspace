"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import { toast } from "react-toastify";
import {
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  ChevronDown,
  Crown,
  Flag,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  RefreshCw,
  Send,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { authFetch } from "@/lib/auth-context";
import { useMeetCall } from "@/lib/meet-call-context";
import type { ChessGame } from "@/lib/chess-storage";
import { getChessGame, joinChessGame, updateChessGame } from "@/lib/chess-storage";
import { supabase } from "@/lib/supabase";
import { ChessMoveAnnounceChip } from "@/components/chess-move-announce-chip";
import { useChessMoveAnnouncement } from "@/hooks/use-chess-move-announcement";
import { useCoarsePointer } from "@/hooks/use-coarse-pointer";
import type { Move } from "chess.js";
import type { Arrow as ChessboardArrow } from "react-chessboard";
import { defaultArrowOptions } from "react-chessboard";
import { ChessBoardWrapper, computeChessBoardSize, useChessBoardSize } from "@/components/chess/ChessBoardWrapper";
import { BoardLayoutShell } from "@/components/chess/board-layout-shell";
import {
  FeedbackPanel,
  SidebarTitle,
  SidebarState,
  SidebarStatGrid,
  SidebarStat,
  SidebarDominant,
  SidebarButton,
} from "@/components/chess/board-workspace";
import { GamePuzzleCoachChat } from "@/components/chess/GamePuzzleCoachChat";
import { ChessMoveHistoryPanel, historyFromPgn } from "@/components/chess/chess-move-history-panel";
import { squareStylesForLastMove } from "@/components/chess/move-highlight-styles";
import { useChessLegalMoves } from "@/hooks/use-chess-legal-moves";
import {
  formatClock,
  playSound,
  type ChatMsg,
  type TimeControl,
} from "./chess-workspace-shared";

// ─── Clock Component ──────────────────────────────────────────────────────────

function Clock({ ms, active, low, compact }: { ms: number; active: boolean; low: boolean; compact?: boolean }) {
  const [display, setDisplay] = useState(ms);
  const ref = useRef(ms);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => { ref.current = ms; setDisplay(ms); }, [ms]);

  useEffect(() => {
    if (tickRef.current) clearInterval(tickRef.current);
    if (!active || ms <= 0) return;
    const start = Date.now();
    const startMs = ref.current;
    tickRef.current = setInterval(() => {
      const elapsed = Date.now() - start;
      const remaining = Math.max(0, startMs - elapsed);
      setDisplay(remaining);
      if (remaining <= 0 && tickRef.current) clearInterval(tickRef.current);
    }, 100);
    return () => { if (tickRef.current) clearInterval(tickRef.current); };
  }, [active, ms]);

  const urgent = display <= 10000;
  const box = compact
    ? "rounded-lg px-2.5 py-1 font-mono text-base font-bold tabular-nums min-w-[3.25rem] text-center"
    : "rounded-xl px-5 py-3 font-mono text-3xl font-bold tabular-nums";
  return (
    <div className={`flex shrink-0 items-center justify-center transition-colors ${box} ${
      active
        ? urgent ? "bg-red-500 text-white" : low ? "bg-amber-400 text-white" : "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
        : "bg-zinc-100 text-zinc-400 dark:bg-zinc-800 dark:text-zinc-500"
    }`}>
      {ms === 0 ? "∞" : formatClock(display)}
    </div>
  );
}

// ─── Chat Panel ───────────────────────────────────────────────────────────────

function ChatPanel({
  roomCode,
  myColor,
  expanded,
  onToggle,
}: {
  roomCode: string;
  myColor: "white" | "black" | null;
  expanded: boolean;
  onToggle: () => void;
}) {
  const [msgs, setMsgs]   = useState<ChatMsg[]>([]);
  const [text, setText]   = useState("");
  const bottomRef         = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const ch = supabase.channel(`chess-chat:${roomCode}`)
      .on("broadcast", { event: "msg" }, ({ payload }) => {
        setMsgs((prev) => [...prev, payload as ChatMsg]);
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [roomCode]);

  useEffect(() => {
    if (expanded) bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, expanded]);

  function send() {
    const t = text.trim();
    if (!t || !myColor) return;
    const msg: ChatMsg = { id: Date.now().toString(), sender: myColor, text: t, ts: Date.now() };
    supabase.channel(`chess-chat:${roomCode}`).send({ type: "broadcast", event: "msg", payload: msg });
    setMsgs((prev) => [...prev, msg]);
    setText("");
  }

  const recent = msgs.slice(-5);

  return (
    <div className="shrink-0 overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between gap-2 border-b border-zinc-100 px-2.5 py-1.5 text-left dark:border-zinc-800"
      >
        <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-500">
          <MessageSquare className="h-3 w-3 shrink-0" />
          Chat
          {msgs.length > 0 && <span className="font-normal text-zinc-400">({msgs.length})</span>}
        </span>
        <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform ${expanded ? "rotate-180" : ""}`} />
      </button>
      {expanded && (
        <>
          <div className="max-h-28 space-y-1 overflow-y-auto px-2.5 py-2">
            {recent.length === 0 && (
              <p className="text-center text-[11px] text-zinc-400">No messages yet.</p>
            )}
            {recent.map((m) => (
              <div key={m.id} className={`flex ${m.sender === myColor ? "justify-end" : "justify-start"}`}>
                <span className={`max-w-[85%] rounded-lg px-2 py-0.5 text-[11px] leading-snug ${
                  m.sender === myColor
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-100"
                }`}>{m.text}</span>
              </div>
            ))}
            <div ref={bottomRef} className="h-px" aria-hidden />
          </div>
          <div className="flex gap-1 border-t border-zinc-100 p-1.5 dark:border-zinc-800">
            <input
              value={text} onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && send()}
              placeholder="Type a message…"
              className="min-w-0 flex-1 rounded-md border border-zinc-200 bg-zinc-50 px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-800 dark:text-white"
            />
            <button type="button" onClick={send} className="shrink-0 rounded-md bg-zinc-900 p-1.5 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900">
              <Send className="h-3 w-3" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// ─── Play Game ────────────────────────────────────────────────────────────────

export function PlayGame({ initialGame, userId, userName, tc, onBack, onReview }: {
  initialGame: ChessGame; userId: string; userName: string; tc: TimeControl;
  onBack: () => void;
  onReview: (pgn: string, white: string, black: string, gameId: string) => void;
}) {
  const [gameState, setGameState] = useState<ChessGame>(initialGame);
  const [chess]    = useState(() => new Chess(initialGame.fen));
  const [fen, setFen]               = useState(initialGame.fen);
  const [lastMove, setLastMove]     = useState<[string, string] | null>(null);
  const [lastMoveBy, setLastMoveBy] = useState<"self" | "opponent" | null>(null);
  const [status, setStatus]         = useState("");
  const [copied, setCopied]         = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [muted, setMuted]           = useState(false);
  const mutedRef = useRef(muted);
  useEffect(() => { mutedRef.current = muted; }, [muted]);
  const [drawOffer, setDrawOffer]   = useState<"sent" | "received" | null>(null);
  const [rematch, setRematch]       = useState<"sent" | "received" | null>(null);
  const [opponentName, setOpponentName] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);

  // ── Waiting room: measure the board height in pixels and apply it as the
  //    fixed height of the left panel so they line up perfectly. CSS flex
  //    height matching was unreliable across the resize observers the board
  //    component does internally; a JS measurement is more deterministic.
  const waitingBoardRef = useRef<HTMLDivElement>(null);
  const [waitingPanelHeight, setWaitingPanelHeight] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = waitingBoardRef.current;
    if (!el) return;
    const sync = () => {
      const h = el.getBoundingClientRect().height;
      if (h > 0) setWaitingPanelHeight(h);
    };
    sync();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(sync);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, [gameState.status]);

  const { requestJoin, connecting: voiceConnecting, error: voiceError, session: voiceSession } = useMeetCall();
  const livekitConfigured = Boolean(process.env.NEXT_PUBLIC_LIVEKIT_URL);
  const voiceRoom         = gameState.roomCode;
  const voiceConnected    = voiceSession?.displayName === voiceRoom;
  const voiceErrRef       = useRef<string | null>(null);

  const startTimeRef = useRef<number | null>(null);
  const { chip: moveAnnounceChip, announce: announceMove } = useChessMoveAnnouncement();
  const coarsePointer = useCoarsePointer();
  const prevPgnMoveCountRef = useRef(0);

  useEffect(() => {
    const c = new Chess();
    try {
      c.loadPgn(initialGame.pgn ?? "");
    } catch {
      /* noop */
    }
    prevPgnMoveCountRef.current = c.history().length;
  }, [initialGame.roomCode, initialGame.pgn]);

  useEffect(() => {
    const c = new Chess();
    try {
      c.loadPgn(initialGame.pgn ?? "");
    } catch {
      setLastMove(null);
      setLastMoveBy(null);
      return;
    }
    const hist = c.history({ verbose: true }) as Move[];
    if (hist.length === 0) {
      setLastMove(null);
      setLastMoveBy(null);
      return;
    }
    const last = hist[hist.length - 1];
    setLastMove([last.from, last.to]);
    const imWhite = initialGame.whiteUserId === userId;
    const imBlack = initialGame.blackUserId === userId;
    if (!imWhite && !imBlack) {
      setLastMoveBy(null);
      return;
    }
    const selfMoved = imWhite ? last.color === "w" : last.color === "b";
    setLastMoveBy(selfMoved ? "self" : "opponent");
  }, [initialGame.pgn, initialGame.roomCode, userId, initialGame.whiteUserId, initialGame.blackUserId]);

  const boardSize = useChessBoardSize();
  const [sidePanelMaxH, setSidePanelMaxH] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    const PLAYER_ROW = 40;
    const BOARD_GAPS = 18;
    const ANNOUNCE_RESERVE = 48;
    const mqMd = window.matchMedia("(min-width: 768px)");
    const apply = () => {
      const s = computeChessBoardSize();
      setSidePanelMaxH(mqMd.matches && s > 0 ? s + PLAYER_ROW * 2 + BOARD_GAPS + ANNOUNCE_RESERVE : undefined);
    };
    apply();
    mqMd.addEventListener("change", apply);
    window.addEventListener("resize", apply);
    window.visualViewport?.addEventListener("resize", apply);
    return () => {
      mqMd.removeEventListener("change", apply);
      window.removeEventListener("resize", apply);
      window.visualViewport?.removeEventListener("resize", apply);
    };
  }, []);

  // Timers — unlimited = 0 means ∞; prefer server values if available (refresh-safe)
  const initMs = tc.mins * 60 * 1000;
  const [whiteMs, setWhiteMs] = useState(initialGame.whiteTimeMs ?? initMs);
  const [blackMs, setBlackMs] = useState(initialGame.blackTimeMs ?? initMs);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastTickRef = useRef(Date.now());
  const chessRef = useRef(chess);
  chessRef.current = chess;

  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;

  const isWhite   = gameState.whiteUserId === userId;
  const isBlack   = gameState.blackUserId === userId;
  const myColor   = isWhite ? "white" : isBlack ? "black" : null;
  const isMyTurn  = myColor === (gameState.turn === "w" ? "white" : "black");
  const isWaiting = gameState.status === "waiting";
  const isOver    = ["finished", "resigned", "draw", "timeout"].includes(gameState.status);

  // ── Timer tick ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (isOver || isWaiting || initMs === 0 || gameState.status !== "active") return;

    lastTickRef.current = Date.now();
    timerRef.current = setInterval(() => {
      const now = Date.now();
      const delta = now - lastTickRef.current;
      lastTickRef.current = now;

      if (gameState.turn === "w") {
        setWhiteMs((prev) => {
          const next = Math.max(0, prev - delta);
          if (next <= 0) handleTimeout("white");
          return next;
        });
      } else {
        setBlackMs((prev) => {
          const next = Math.max(0, prev - delta);
          if (next <= 0) handleTimeout("black");
          return next;
        });
      }
    }, 200);

    return () => { if (timerRef.current) clearInterval(timerRef.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState.turn, gameState.status, isOver, isWaiting]);

  // ── Realtime subscription ─────────────────────────────────────────────────
  useEffect(() => {
    const channel = supabase.channel(`chess:${gameState.roomCode}`)
      .on("postgres_changes", {
        event: "UPDATE", schema: "public", table: "chess_games",
        filter: `room_code=eq.${gameState.roomCode}`,
      }, (payload) => {
        const row = payload.new as Record<string, unknown>;
        const prevSnap = gameStateRef.current;
        const nextPgn = String(row.pgn ?? prevSnap.pgn);

        setGameState((prev) => ({
          ...prev,
          fen:          String(row.fen ?? prev.fen),
          pgn:          nextPgn,
          turn:         (row.turn ?? prev.turn) as "w" | "b",
          status:       (row.status ?? prev.status) as ChessGame["status"],
          winner:       (row.winner ?? null) as ChessGame["winner"],
          whiteUserId:  row.white_user_id ? String(row.white_user_id) : prev.whiteUserId,
          blackUserId:  row.black_user_id ? String(row.black_user_id) : prev.blackUserId,
          updatedAt:    String(row.updated_at ?? prev.updatedAt),
        }));

        // Sync clocks from Realtime
        if (row.white_time_ms != null) setWhiteMs(Number(row.white_time_ms));
        if (row.black_time_ms != null) setBlackMs(Number(row.black_time_ms));

        if (typeof row.fen === "string") {
          const newChess = new Chess();
          try {
            newChess.loadPgn(nextPgn);
          } catch {
            /* noop */
          }
          const hist = newChess.history({ verbose: true }) as Move[];
          const len = hist.length;
          if (len < prevPgnMoveCountRef.current) {
            prevPgnMoveCountRef.current = len;
          } else if (len > prevPgnMoveCountRef.current) {
            const last = hist[len - 1];
            if (last) {
              const oppMoved =
                myColor == null
                  ? true
                  : myColor === "white"
                    ? last.color === "b"
                    : last.color === "w";
              if (oppMoved) announceMove(last, newChess);
            }
            prevPgnMoveCountRef.current = len;
          }
          try {
            if (hist.length > 0) {
              const last = hist[hist.length - 1];
              setLastMove([last.from, last.to]);
              if (myColor == null) setLastMoveBy(null);
              else {
                const selfMoved = myColor === "white" ? last.color === "w" : last.color === "b";
                setLastMoveBy(selfMoved ? "self" : "opponent");
              }
            } else {
              setLastMove(null);
              setLastMoveBy(null);
            }
          } catch {
            /* noop */
          }
          chessRef.current.load(row.fen as string);
          setFen(row.fen as string);
        }
      })
      .on("broadcast", { event: "draw_offer" }, ({ payload }) => {
        if ((payload as { from: string }).from !== myColor) setDrawOffer("received");
      })
      .on("broadcast", { event: "draw_decline" }, () => setDrawOffer(null))
      .on("broadcast", { event: "rematch_offer" }, ({ payload }) => {
        const from = (payload as { from: string }).from;
        if (from === "accepted") return;
        if (from !== myColor) setRematch("received");
      })
      .on("broadcast", { event: "hello" }, ({ payload }) => {
        const p = payload as { name: string; color: string };
        if (p.color !== myColor) setOpponentName(p.name);
      })
      .subscribe(() => {
        // Announce yourself once subscribed
        channel.send({ type: "broadcast", event: "hello", payload: { name: userName, color: myColor ?? "spectator" } });
      });
    return () => { supabase.removeChannel(channel); };
  }, [gameState.roomCode, myColor, userName, announceMove]);

  // Poll game state as Realtime fallback (waiting + active play)
  const lastPollPgnRef = useRef(gameState.pgn);
  useEffect(() => {
    if (isOver) return;
    const ms = isWaiting ? 3000 : 1500;
    const interval = setInterval(async () => {
      try {
        const g = await getChessGame(gameState.roomCode);
        if (!g) return;

        // Waiting → active transition
        if (isWaiting && g.status !== "waiting") {
          setGameState((prev) => ({
            ...prev,
            status: g.status,
            blackUserId: g.blackUserId,
            whiteUserId: g.whiteUserId,
            updatedAt: g.updatedAt,
          }));
          // Re-announce ourselves so opponent learns our name
          try {
            supabase.channel(`chess:${gameState.roomCode}`).send({
              type: "broadcast", event: "hello",
              payload: { name: userName, color: myColor ?? "spectator" },
            });
          } catch { /* ignore */ }
          return;
        }

        // Always sync status changes (resign, timeout, draw don't change PGN)
        const statusChanged = g.status !== gameStateRef.current.status;
        if (statusChanged) {
          setGameState((prev) => ({
            ...prev,
            status: g.status,
            winner: g.winner,
            updatedAt: g.updatedAt,
          }));
        }

        // Skip move sync if PGN hasn't changed
        if (g.pgn === lastPollPgnRef.current) return;
        lastPollPgnRef.current = g.pgn;

        // Parse the server PGN
        const serverChess = new Chess();
        try { serverChess.loadPgn(g.pgn); } catch { return; }
        const serverHist = serverChess.history({ verbose: true }) as Move[];
        const localHist = chess.history({ verbose: true }) as Move[];

        // Only apply if server has more moves than local (opponent moved)
        if (serverHist.length <= localHist.length) {
          // Server caught up to our own move — just sync updatedAt
          setGameState((prev) => ({ ...prev, updatedAt: g.updatedAt }));
          prevPgnMoveCountRef.current = serverHist.length;
          return;
        }

        // Opponent made a move — sync board + clocks
        try { chess.loadPgn(g.pgn); } catch { return; }
        const newFen = chess.fen();
        setFen(newFen);

        // Sync clocks from server
        if (g.whiteTimeMs != null) setWhiteMs(g.whiteTimeMs);
        if (g.blackTimeMs != null) setBlackMs(g.blackTimeMs);

        const last = serverHist[serverHist.length - 1];
        if (last) {
          setLastMove([last.from, last.to]);
          setLastMoveBy("opponent");
          announceMove(last, serverChess);
          if (serverChess.isCheck()) playSound("check", mutedRef.current);
          else if (last.flags.includes("c")) playSound("capture", mutedRef.current);
          else playSound("move", mutedRef.current);
        }
        prevPgnMoveCountRef.current = serverHist.length;

        setGameState((prev) => ({
          ...prev,
          fen: g.fen,
          pgn: g.pgn,
          turn: g.turn,
          status: g.status,
          winner: g.winner,
          updatedAt: g.updatedAt,
        }));
      } catch { /* ignore */ }
    }, ms);
    return () => clearInterval(interval);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState.roomCode, isOver, isWaiting]);

  // Track game start time when game becomes active
  useEffect(() => {
    if (gameState.status === "active" && startTimeRef.current === null) {
      startTimeRef.current = Date.now();
    }
  }, [gameState.status]);

  useEffect(() => {
    if (!voiceError || voiceError === voiceErrRef.current) return;
    voiceErrRef.current = voiceError;
    if (voiceError === "no_url") toast.error("Voice chat is not configured on this site.");
    else if (voiceError === "invalid_room") toast.error("This room cannot be used for voice.");
    else toast.error("Could not start voice call.");
  }, [voiceError]);

  useEffect(() => {
    if (!voiceError) voiceErrRef.current = null;
  }, [voiceError]);

  // Helper: builds extra fields to persist when a game ends
  function endMeta(): { white_player: string; black_player: string; time_control: string; duration_seconds: number } {
    const whiteName = isWhite ? userName : (opponentName ?? "Guest");
    const blackName = isBlack ? userName : (opponentName ?? "Guest");
    return {
      white_player: whiteName,
      black_player: blackName,
      time_control: tc.label,
      duration_seconds: startTimeRef.current
        ? Math.floor((Date.now() - startTimeRef.current) / 1000)
        : 0,
    };
  }

  // ── Status text ───────────────────────────────────────────────────────────
  useEffect(() => {
    if (isWaiting)               setStatus("Waiting for opponent…");
    else if (gameState.status === "resigned") setStatus(gameState.winner === "white" ? "Black resigned — White wins!" : "White resigned — Black wins!");
    else if (gameState.status === "timeout") setStatus(gameState.winner === "white" ? "Black ran out of time — White wins!" : "White ran out of time — Black wins!");
    else if (gameState.status === "finished" || gameState.status === "draw") {
      if (gameState.winner === "draw") setStatus("Draw by agreement");
      else setStatus(`${gameState.winner === "white" ? "White" : "Black"} wins by checkmate!`);
    }
    else if (chess.isCheck())   setStatus(`${gameState.turn === "w" ? "White" : "Black"} is in check!`);
    else                        setStatus(`${gameState.turn === "w" ? "White" : "Black"} to move`);
  }, [gameState, chess, isWaiting]);

  // ── Legal move indicators + click-to-move ─────────────────────────────────
  const { legalMoveStyles: playLegalStyles, handlers: playLegalHandlers, clearSelection: clearPlaySelection } = useChessLegalMoves(chessRef, onDrop, isMyTurn && !isOver);

  // ── Move ──────────────────────────────────────────────────────────────────
  function onDrop(sourceSquare: string, targetSquare: string): boolean {
    if (sourceSquare === targetSquare) return false;
    if (!isMyTurn || gameState.status !== "active") return false;

    const move = chess.move({ from: sourceSquare, to: targetSquare, promotion: "q" });
    if (!move) return false;

    announceMove(move, chess);

    // Sound
    if (chess.isCheck())          playSound("check",   muted);
    else if (move.flags.includes("c")) playSound("capture", muted);
    else if (move.flags.includes("k") || move.flags.includes("q")) playSound("castle", muted);
    else                               playSound("move",    muted);

    const newFen = chess.fen();
    setFen(newFen);
    setLastMove([sourceSquare, targetSquare]);
    setLastMoveBy("self");

    // Increment time after move
    if (initMs > 0) {
      if (myColor === "white") setWhiteMs((p) => p + tc.inc * 1000);
      else                     setBlackMs((p) => p + tc.inc * 1000);
    }

    let newStatus: ChessGame["status"] = "active";
    let winner: ChessGame["winner"] = null;
    const isTerminal = chess.isCheckmate() || chess.isDraw() || chess.isStalemate() || chess.isThreefoldRepetition();
    if (chess.isCheckmate())                                   { newStatus = "finished"; winner = myColor === "white" ? "white" : "black"; }
    else if (chess.isDraw() || chess.isStalemate() || chess.isThreefoldRepetition()) { newStatus = "draw"; winner = "draw"; }

    const extra = isTerminal ? endMeta() : {};
    // Include clock times so opponent can sync
    const clockPatch: { white_time_ms?: number; black_time_ms?: number } = {};
    if (initMs > 0) {
      // Read the latest values after increment
      if (myColor === "white") {
        clockPatch.white_time_ms = whiteMs + tc.inc * 1000;
        clockPatch.black_time_ms = blackMs;
      } else {
        clockPatch.white_time_ms = whiteMs;
        clockPatch.black_time_ms = blackMs + tc.inc * 1000;
      }
    }
    updateChessGame(gameState.roomCode, { fen: newFen, pgn: chess.pgn(), turn: chess.turn(), status: newStatus, winner, ...clockPatch, ...extra })
      .catch(() => { chess.undo(); setFen(chess.fen()); toast.error("Failed to sync move"); });

    return true;
  }

  async function handleResign() {
    if (!confirm("Resign this game?")) return;
    await updateChessGame(gameState.roomCode, {
      status: "resigned",
      winner: myColor === "white" ? "black" : "white",
      ...endMeta(),
    }).catch(() => toast.error("Failed to resign"));
  }

  async function handleTimeout(side: "white" | "black") {
    if (timerRef.current) clearInterval(timerRef.current);
    await updateChessGame(gameState.roomCode, {
      status: "timeout" as ChessGame["status"],
      winner: side === "white" ? "black" : "white",
      ...endMeta(),
    }).catch(() => {});
  }

  function offerDraw() {
    setDrawOffer("sent");
    supabase.channel(`chess:${gameState.roomCode}`).send({ type: "broadcast", event: "draw_offer", payload: { from: myColor } });
  }

  function acceptDraw() {
    setDrawOffer(null);
    updateChessGame(gameState.roomCode, { status: "draw", winner: "draw", ...endMeta() });
  }

  function declineDraw() {
    setDrawOffer(null);
    supabase.channel(`chess:${gameState.roomCode}`).send({ type: "broadcast", event: "draw_decline", payload: {} });
  }

  async function handleRematch() {
    const newChess = new Chess();
    chess.load(newChess.fen());
    setFen(newChess.fen());
    setLastMove(null);
    setLastMoveBy(null);
    prevPgnMoveCountRef.current = 0;
    setWhiteMs(initMs); setBlackMs(initMs);
    setRematch(null); setDrawOffer(null);
    startTimeRef.current = Date.now();
    await updateChessGame(gameState.roomCode, { fen: newChess.fen(), pgn: "", turn: "w", status: "active", winner: null })
      .catch(() => toast.error("Failed to reset"));
    supabase.channel(`chess:${gameState.roomCode}`).send({ type: "broadcast", event: "rematch_offer", payload: { from: "accepted" } });
  }

  function copyCode() {
    navigator.clipboard.writeText(gameState.roomCode).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); });
  }

  function copyLink() {
    const url = `${window.location.origin}/chess/room/${gameState.roomCode}`;
    navigator.clipboard.writeText(url).then(() => { setCopiedLink(true); setTimeout(() => setCopiedLink(false), 2000); });
  }

  const opponentLabel = opponentName ?? "Opponent";
  const blackLabel = isBlack ? `${userName} (You)` : `${opponentLabel}`;
  const whiteLabel = isWhite ? `${userName} (You)` : `${opponentLabel}`;

  const opponentDisplay = isWaiting ? "Waiting…" : opponentLabel;
  const topIsBlack = myColor === "white" || myColor === null;
  const topName = myColor === null ? blackLabel.replace(" (You)", "") : opponentDisplay;
  const bottomName = myColor === null ? whiteLabel.replace(" (You)", "") : `${userName} (You)`;

  const topMs = topIsBlack ? blackMs : whiteMs;
  const topClockActive =
    (topIsBlack ? gameState.turn === "b" : gameState.turn === "w") && !isOver && !isWaiting;
  const topLow = topIsBlack ? blackMs < 30000 : whiteMs < 30000;

  const bottomMs = topIsBlack ? whiteMs : blackMs;
  const bottomClockActive =
    (topIsBlack ? gameState.turn === "w" : gameState.turn === "b") && !isOver && !isWaiting;
  const bottomLow = topIsBlack ? whiteMs < 30000 : blackMs < 30000;

  const playMoveHistoryVerbose = useMemo(
    () => historyFromPgn(gameState.pgn ?? ""),
    [gameState.pgn],
  );

  // ── Waiting-room lobby ────────────────────────────────────────────────
  //
  // Two-column composition: a wider info card on the left (360px) and a
  // slightly tighter board on the right (max 500px) so the two sides feel
  // visually balanced. The left card's height is JS-measured against the
  // board so both columns line up exactly. Internal spacing follows a 4/8/16
  // rhythm: gap-1.5 for inline rows, my-4 for major sections, p-6 outer.
  if (isWaiting) {
    return (
      <div className="flex h-full min-h-0 w-full flex-1 items-center justify-center overflow-y-auto bg-zinc-100 dark:bg-[#1e1e1e]">
        <div
          className="mx-auto flex w-full flex-col gap-6 px-6 py-8 lg:flex-row lg:items-start lg:gap-8"
          style={{ maxWidth: 1000 }}
        >
          {/* ── Left column: info card ─────────────────────────────────── */}
          <div
            className="flex w-full shrink-0 flex-col gap-3 lg:w-[360px]"
            style={waitingPanelHeight ? { height: waitingPanelHeight } : undefined}
          >
            <button
              type="button"
              onClick={onBack}
              className="flex w-fit items-center gap-1.5 text-sm font-medium text-zinc-500 transition hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
            >
              <ArrowLeft className="h-4 w-4" /> Back to lobby
            </button>

            <div className="flex flex-1 flex-col rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
              {/* ── Status row ── */}
              <div className="flex items-center gap-2">
                <span className="relative flex h-2.5 w-2.5">
                  <span
                    className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60"
                    style={{ backgroundColor: "#769656" }}
                  />
                  <span
                    className="relative inline-flex h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: "#769656" }}
                  />
                </span>
                <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                  Waiting for opponent…
                </span>
              </div>

              {/* ── Room code (clickable) ── */}
              <button
                type="button"
                onClick={copyCode}
                className="group mt-5 block w-full rounded-xl border border-zinc-200 bg-zinc-50 px-5 py-5 text-center transition hover:border-zinc-300 dark:border-zinc-700 dark:bg-zinc-800/60 dark:hover:border-zinc-600"
                title={copied ? "Copied!" : "Click to copy room code"}
              >
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-400">
                  Room code
                </p>
                <span
                  className="mt-1.5 block font-mono font-black tabular-nums text-zinc-900 dark:text-zinc-100"
                  style={{ fontSize: 40, letterSpacing: "0.1em", lineHeight: 1.1 }}
                >
                  {gameState.roomCode}
                </span>
                <p className="mt-2 inline-flex items-center justify-center gap-1 text-[11px] font-medium text-zinc-400 group-hover:text-zinc-600 dark:group-hover:text-zinc-300">
                  {copied ? (
                    <><Check className="h-3 w-3 text-emerald-500" /> Copied!</>
                  ) : (
                    <><Copy className="h-3 w-3" /> Click to copy</>
                  )}
                </p>
              </button>

              {/* ── Copy invite link — primary action ── */}
              <button
                onClick={copyLink}
                style={{ backgroundColor: "#769656" }}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-95"
              >
                {copiedLink ? (
                  <><Check className="h-4 w-4" /> Link copied!</>
                ) : (
                  <><Copy className="h-4 w-4" /> Copy invite link</>
                )}
              </button>

              {/* ── Meta pills ── */}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2.5 py-1 text-[11px] font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                  ⏱ {tc.label}
                </span>
                <span
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold"
                  style={{
                    backgroundColor: "rgba(118,150,86,0.12)",
                    color: "#5d8a4e",
                  }}
                >
                  {(myColor ?? "random") === "black" ? "♚" : "♔"} Playing as {myColor ?? "random"}
                </span>
              </div>

              {/* ── Bottom helper — pinned via mt-auto + soft top border ── */}
              <div className="mt-auto flex flex-col items-center gap-2 border-t border-zinc-100 pt-5 text-center dark:border-zinc-800">
                <span className="chess-gentle-pulse text-4xl" aria-hidden>
                  ♞
                </span>
                <p className="text-[13px] font-medium leading-snug text-zinc-700 dark:text-zinc-200">
                  Share the code with your opponent
                </p>
                <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
                  Most games start within 30 seconds
                </p>
              </div>
            </div>
          </div>

          {/* ── Right column: board (anchored, slightly tighter) ──────── */}
          <div className="flex min-h-0 flex-1 items-start justify-center">
            <div
              ref={waitingBoardRef}
              className="w-full max-w-[500px] opacity-70 transition-opacity"
            >
              <ChessBoardWrapper
                className="overflow-hidden"
                fixedEdgeNotation={false}
                options={{
                  position: fen,
                  boardOrientation: myColor ?? "white",
                  allowDragging: false,
                }}
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Active game / game over ─────────────────────────────────────────
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-2 overflow-hidden bg-zinc-100 p-2 dark:bg-zinc-950 sm:gap-3 sm:p-3 md:flex-row md:items-stretch md:justify-center md:gap-4">
      {/* ── Board column (opponent above, you below) ─────────────────────── */}
      <div
        className={
          boardSize > 0
            ? "flex min-h-0 min-w-0 flex-1 flex-col items-stretch gap-1.5 md:flex-none"
            : "flex min-h-0 min-w-0 w-full max-w-full flex-1 flex-col items-stretch gap-1.5 md:min-w-0 md:flex-1"
        }
        style={boardSize > 0 ? { width: boardSize, maxWidth: "100%" } : undefined}
      >
        <div className="flex h-10 shrink-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div
              className={`h-2.5 w-2.5 shrink-0 rounded-full ring-1 ${
                topIsBlack ? "bg-zinc-800 ring-zinc-600" : "bg-zinc-100 ring-zinc-300"
              }`}
            />
            <span className="truncate text-sm font-medium text-zinc-700 dark:text-zinc-300">
              {topIsBlack ? "♚" : "♔"} {topName}
            </span>
            {topClockActive && (
              <span className="shrink-0 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                ●
              </span>
            )}
          </div>
          <Clock ms={topMs} active={topClockActive} low={topLow} compact />
        </div>

        <div className="flex min-h-0 w-full shrink-0 justify-center overflow-hidden md:justify-start">
          <ChessBoardWrapper
            className="shrink-0 overflow-hidden rounded-lg"
            fixedEdgeNotation={false}
            options={{
              position: fen,
              onPieceDrop: ({ sourceSquare, targetSquare }) => { clearPlaySelection(); return onDrop(sourceSquare, targetSquare ?? ""); },
              boardOrientation: myColor ?? "white",
              allowDragging: isMyTurn && !isOver && !coarsePointer,
              squareStyles: {
                ...(lastMove != null
                  ? squareStylesForLastMove(
                      lastMove[0],
                      lastMove[1],
                      lastMoveBy === "self" ? "user" : "opponent",
                    )
                  : {}),
                ...playLegalStyles,
              },
              ...playLegalHandlers,
            }}
          />
        </div>

        <div className="flex h-10 shrink-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div
              className={`h-2.5 w-2.5 shrink-0 rounded-full ring-1 ${
                topIsBlack ? "bg-zinc-100 ring-zinc-300" : "bg-zinc-800 ring-zinc-600"
              }`}
            />
            <span className="truncate text-sm font-medium text-zinc-700 dark:text-zinc-300">
              {topIsBlack ? "♔" : "♚"} {bottomName}
            </span>
            {bottomClockActive && (
              <span className="shrink-0 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                ●
              </span>
            )}
          </div>
          <Clock ms={bottomMs} active={bottomClockActive} low={bottomLow} compact />
        </div>
        <ChessMoveAnnounceChip text={moveAnnounceChip} />
      </div>

      {/* ── Side panel (height-capped to board column on md+) ───────────── */}
      <div
        className="flex min-h-0 w-full min-w-0 flex-col gap-2 overflow-y-auto overflow-x-hidden md:w-[17.5rem] md:max-w-[17.5rem] md:shrink-0"
        style={sidePanelMaxH !== undefined ? { maxHeight: sidePanelMaxH } : undefined}
      >
        {/* 1. Room code — compact */}
        <div className="flex shrink-0 flex-wrap items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2 py-1.5 dark:border-zinc-700 dark:bg-zinc-900">
          <span className="font-mono text-sm font-bold tracking-widest text-zinc-900 dark:text-zinc-100">
            {gameState.roomCode}
          </span>
          <button
            type="button"
            onClick={copyCode}
            title="Copy code"
            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        </div>

        {/* 2. Status */}
        <div
          className={`shrink-0 rounded-lg border px-2.5 py-2 text-xs font-medium ${
            isOver
              ? "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-400"
              : "border-zinc-200 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
          }`}
        >
          <div className="flex items-start gap-2">
            {isOver && <Trophy className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
            <span>{status}</span>
          </div>
        </div>

        {/* Draw / rematch — compact */}
        {drawOffer === "received" && (
          <div className="flex shrink-0 flex-wrap items-center gap-1.5 rounded-lg border border-zinc-200 bg-white p-2 dark:border-zinc-700 dark:bg-zinc-900">
            <p className="min-w-0 flex-1 text-xs text-zinc-700 dark:text-zinc-200">Draw offered</p>
            <button type="button" onClick={acceptDraw} className="rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700">
              Accept
            </button>
            <button type="button" onClick={declineDraw} className="rounded-md border border-zinc-300 px-2 py-1 text-[11px] text-zinc-600 dark:border-zinc-600 dark:text-zinc-300">
              Decline
            </button>
          </div>
        )}
        {rematch === "received" && (
          <div className="flex shrink-0 flex-wrap items-center gap-1.5 rounded-lg border border-zinc-200 bg-white p-2 dark:border-zinc-700 dark:bg-zinc-900">
            <p className="min-w-0 flex-1 text-xs text-zinc-700 dark:text-zinc-200">Rematch?</p>
            <button type="button" onClick={handleRematch} className="rounded-md bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700">
              Accept
            </button>
            <button type="button" onClick={() => setRematch(null)} className="rounded-md border border-zinc-300 px-2 py-1 text-[11px] text-zinc-600 dark:border-zinc-600 dark:text-zinc-300">
              Decline
            </button>
          </div>
        )}
        {rematch === "sent" && isOver && (
          <p className="shrink-0 rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1.5 text-center text-[11px] text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800/50 dark:text-zinc-400">
            Waiting for opponent to accept…
          </p>
        )}

        {/* Action row */}
        <div className="flex shrink-0 flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            title={muted ? "Unmute" : "Mute"}
            className="flex items-center gap-1 rounded-lg border border-zinc-300 px-2 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>
          {!isWaiting && !isOver && (
            <>
              {drawOffer === null && (
                <button
                  type="button"
                  onClick={offerDraw}
                  className="rounded-lg border border-zinc-300 px-2 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  ½ Draw
                </button>
              )}
              {drawOffer === "sent" && (
                <span className="flex items-center rounded-lg border border-zinc-200 px-2 py-1.5 text-xs text-zinc-400">
                  Draw sent…
                </span>
              )}
              <button
                type="button"
                onClick={handleResign}
                className="flex items-center gap-1 rounded-lg border border-zinc-300 px-2 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <Flag className="h-3.5 w-3.5" /> Resign
              </button>
            </>
          )}
          {isOver && (
            <>
              <button
                type="button"
                onClick={() => {
                  setRematch("sent");
                  supabase.channel(`chess:${gameState.roomCode}`).send({
                    type: "broadcast",
                    event: "rematch_offer",
                    payload: { from: myColor },
                  });
                }}
                className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-emerald-600 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <RefreshCw className="h-3 w-3" /> Again
              </button>
              {gameState.pgn && (
                <button
                  type="button"
                  onClick={() =>
                    onReview(
                      gameState.pgn,
                      whiteLabel.replace(" (You)", ""),
                      blackLabel.replace(" (You)", ""),
                      gameState.id,
                    )
                  }
                  className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-zinc-300 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <BookOpen className="h-3 w-3" /> Review
                </button>
              )}
            </>
          )}
        </div>

        {/* 3. Moves — fills remaining space */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:min-h-[4rem]">
          <ChessMoveHistoryPanel
            fillHeight
            className="min-h-0 flex-1"
            historyVerbose={playMoveHistoryVerbose}
            userSide={myColor ?? "spectator"}
          />
        </div>

        {/* 4. Chat — collapsible */}
        {myColor ? (
          <ChatPanel
            roomCode={gameState.roomCode}
            myColor={myColor}
            expanded={chatOpen}
            onToggle={() => setChatOpen((o) => !o)}
          />
        ) : null}

        {/* 5. Voice — compact */}
        {!livekitConfigured ? (
          <p className="shrink-0 text-[10px] text-zinc-400">Voice unavailable.</p>
        ) : voiceConnected ? (
          <button
            type="button"
            onClick={() => {
              // Open call in a new tab so the chess game is not lost
              window.open(`/call/${encodeURIComponent(voiceRoom)}`, "_blank");
            }}
            className="shrink-0 flex items-center justify-center gap-1 rounded-lg border border-zinc-200 py-1.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <Mic className="h-3 w-3" /> Call window
          </button>
        ) : (
          <button
            type="button"
            disabled={voiceConnecting}
            onClick={() => requestJoin(voiceRoom)}
            className="flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-60 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200 dark:hover:bg-emerald-950/50"
          >
            {voiceConnecting ? <Loader2 className="h-3 w-3 animate-spin" /> : <span aria-hidden>🎤</span>}
            {voiceConnecting ? "Connecting…" : "Voice Call"}
          </button>
        )}
      </div>
    </div>
  );
}
