import { NextResponse } from "next/server";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import { createOpenAI } from "@/lib/openai-client";
import { Chess } from "chess.js";

const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });

type Body = {
  fen: string;          // position BEFORE the move
  fenAfter?: string;    // position AFTER the move (optional — enables grounding on the resulting position)
  moveSan: string;      // move played (SAN)
  moveUci?: string;     // move played (UCI)
  bestUci: string;      // best move according to Stockfish (UCI)
  bestSan?: string;     // best move (SAN) — if omitted, derived from fen + bestUci
  pv?: string[];        // principal variation after the best move (SAN), engine-reported — never invented
  evalBeforeCp?: number; // centipawns, mover's POV, before the move (mate scores pre-clamped by the caller)
  evalAfterCp?: number;  // centipawns, mover's POV, after the move actually played
  cpLoss: number;       // centipawn loss
  classification: string; // "brilliant" | "great" | "good" | "inaccuracy" | "mistake" | "blunder"
  color: "w" | "b";
  moveNum: number;
};

// Convert UCI to SAN for the best move
function uciToSan(fen: string, uci: string): string {
  if (!uci || uci.length < 4) return uci;
  try {
    const chess = new Chess(fen);
    const move = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4] ?? "q",
    });
    return move?.san ?? uci;
  } catch {
    return uci;
  }
}

const QUALITY: Record<string, string> = {
  brilliant:  "a brilliant sacrifice",
  great:      "a great move",
  good:       "a solid move",
  inaccuracy: "an inaccuracy",
  mistake:    "a mistake",
  blunder:    "a blunder",
};

export async function POST(req: Request) {
  const openAiUser = await requireOpenAiUser(req);
  if (openAiUser instanceof NextResponse) return openAiUser;
  try {
    const body = await req.json() as Body;
    const {
      fen, fenAfter, moveSan, moveUci, bestUci, pv, evalBeforeCp, evalAfterCp,
      cpLoss, classification, color, moveNum,
    } = body;

    const side = color === "w" ? "White" : "Black";
    const bestSan = body.bestSan || uciToSan(fen, bestUci);
    const quality = QUALITY[classification] ?? classification;
    const isBetter = classification === "brilliant" || classification === "great" || classification === "good";

    // Grounding facts — only what the engine actually reported. The model is
    // told below to never go beyond this; it has no board vision of its own.
    const facts = [
      `Position before the move (FEN): ${fen}`,
      fenAfter ? `Position after the move (FEN): ${fenAfter}` : null,
      `Move played: ${moveSan}${moveUci ? ` (${moveUci})` : ""}`,
      `Engine's best move here: ${bestSan}${bestUci ? ` (${bestUci})` : ""}`,
      pv && pv.length ? `Engine's expected continuation after ${bestSan}: ${pv.join(" ")}` : null,
      typeof evalBeforeCp === "number"
        ? `Evaluation before the move (${side}'s perspective): ${(evalBeforeCp / 100).toFixed(2)}`
        : null,
      typeof evalAfterCp === "number"
        ? `Evaluation after the move (${side}'s perspective): ${(evalAfterCp / 100).toFixed(2)}`
        : null,
      `Centipawn loss vs. the engine's best move: ${cpLoss}`,
    ].filter(Boolean).join("\n");

    const prompt = isBetter
      ? `Move ${moveNum}: ${side} played ${moveSan}, which is ${quality}.
${facts}

In 2-3 short, encouraging sentences, explain:
1. Why ${moveSan} is strong in this position (what threat or idea it creates)
2. What makes it the right move here

Ground every claim in the facts above — do not invent threats, hanging pieces, or tactics the data doesn't support.`
      : `Move ${moveNum}: ${side} played ${moveSan} (${quality}, ${cpLoss}cp loss). The engine suggests ${bestSan} instead.
${facts}

In 2-3 short, friendly sentences, explain:
1. The specific problem with ${moveSan} in this position (what it allows or misses)
2. Why ${bestSan} is stronger — what does it accomplish?

Distinguish clearly between a pure material loss, a positional weakness, and a tactical blunder — use whichever actually matches the evaluation swing and continuation above. Ground every claim in the facts above: do not invent a hanging piece or a tactic unless the position/continuation actually shows it. If the data given is too thin to pin down the exact tactic, say so plainly instead of guessing.`;

    const completion = await openai.chat.completions.create({
      model: process.env.OPENAI_MODEL ?? "gpt-4.1-mini",
      messages: [
        {
          role: "system",
          content: "You are a chess coach explaining game positions to an improving player using real engine analysis (FEN, evaluations, principal variation) supplied in the prompt. Be concise, specific, and encouraging. Never state a tactic, threat, or hanging piece that isn't supported by the given data — if unsure, say the position is unclear rather than guessing. Avoid jargon unless explained.",
        },
        { role: "user", content: prompt },
      ],
      max_tokens: 160,
      temperature: 0.6,
    });

    return NextResponse.json({
      explanation: completion.choices[0]?.message?.content?.trim() ?? "",
    });
  } catch (e) {
    console.error("review-move error:", e);
    return NextResponse.json({ explanation: "" }, { status: 500 });
  }
}
