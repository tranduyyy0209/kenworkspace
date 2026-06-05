import { NextResponse } from "next/server";
import { countPendingGamePuzzles } from "@/lib/chess/puzzles-api/game-puzzles-repo";
import { NO_STORE_HEADERS } from "@/lib/chess/puzzles-api/constants";
import { DEFAULT_CHESS_COM_USERNAME } from "@/lib/chess/game-puzzle-auto-sync";
import { getAuthUser } from "@/lib/get-auth-user";

/**
 * GET /api/chess/game-puzzles/gate
 *
 * Used by Tampermonkey (or other blockers) to decide whether chess.com
 * should be accessible. `blocked: true` while unsolved game puzzles remain.
 *
 * Auth: `Authorization: Bearer <ken-auth-token>` (same as the web app), or
 * optional `X-Chess-Gate-Token` matching env `CHESS_COM_GATE_TOKEN` when
 * `CHESS_COM_GATE_USER_ID` is set (for scripts that cannot read localStorage).
 */
async function resolveGateUserId(req: Request): Promise<string | null> {
  const user = await getAuthUser(req);
  if (user) return user.id;

  const gateToken = process.env.CHESS_COM_GATE_TOKEN?.trim();
  const gateUserId = process.env.CHESS_COM_GATE_USER_ID?.trim();
  const headerToken = req.headers.get("x-chess-gate-token")?.trim();
  if (gateToken && gateUserId && headerToken && headerToken === gateToken) {
    return gateUserId;
  }
  return null;
}

export async function GET(req: Request): Promise<NextResponse> {
  const userId = await resolveGateUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const pending = await countPendingGamePuzzles(userId);
    const url = new URL(req.url);
    const trainUrl =
      url.searchParams.get("trainUrl")?.trim() ||
      `${url.origin}/chess/games`;

    return NextResponse.json(
      {
        blocked: pending > 0,
        pending,
        chessComUsername: DEFAULT_CHESS_COM_USERNAME,
        trainUrl,
        message:
          pending > 0
            ? `Solve ${pending} puzzle${pending === 1 ? "" : "s"} from your games before playing on Chess.com.`
            : "No pending game puzzles — Chess.com is allowed.",
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (e) {
    console.error("[chess/game-puzzles/gate]", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Gate check failed" },
      { status: 500 },
    );
  }
}
