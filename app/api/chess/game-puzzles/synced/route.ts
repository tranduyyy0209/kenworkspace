import { NextResponse } from "next/server";
import { z } from "zod";
import { NO_STORE_HEADERS } from "@/lib/chess/puzzles-api/constants";
import {
  filterSyncedGameIds,
  getSyncedGamePgn,
  markGamesSynced,
} from "@/lib/chess/puzzles-api/synced-games-repo";
import { getAuthUser } from "@/lib/get-auth-user";
import { filterTacticsSyncedGameIds, isTacticsTableMissing } from "@/lib/chess/tactics/repo";

/**
 * POST /api/chess/game-puzzles/synced
 *   { check: string[] }                                → { synced: string[] }
 *   { mark: { gameId, sourceUrl?, pgn? }[] }            → { ok: true }
 *   { pgnFor: string }                                 → { pgn: string | null }
 *   { checkTactics: string[] }                         → { synced: string[] } (tactics extracted)
 *
 * Server-side "this Chess.com game was already analysed" markers, so
 * "Load new games" does not re-analyse games on another browser/machine.
 */
const GameId = z.string().regex(/^[0-9a-f]{12}$/);
const BodySchema = z.union([
  z.object({ check: z.array(GameId).max(500) }),
  z.object({
    mark: z
      .array(
        z.object({
          gameId: GameId,
          sourceUrl: z.string().max(500).nullable().optional(),
          pgn: z.string().max(100_000).nullable().optional(),
        }),
      )
      .max(500),
  }),
  z.object({ pgnFor: GameId }),
  z.object({ checkTactics: z.array(GameId).max(500) }),
]);

export async function POST(req: Request): Promise<NextResponse> {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", issues: parsed.error.issues.slice(0, 5) },
      { status: 400 },
    );
  }
  try {
    if ("pgnFor" in parsed.data) {
      const pgn = await getSyncedGamePgn(user.id, parsed.data.pgnFor);
      return NextResponse.json({ pgn }, { headers: NO_STORE_HEADERS });
    }
    if ("checkTactics" in parsed.data) {
      try {
        const synced = await filterTacticsSyncedGameIds(user.id, parsed.data.checkTactics);
        return NextResponse.json({ synced }, { headers: NO_STORE_HEADERS });
      } catch (e) {
        if (!isTacticsTableMissing(e)) throw e;
        return NextResponse.json(
          { error: "Run scripts/sql/chess_game_tactics.sql in Supabase first.", needsMigration: true },
          { status: 503 },
        );
      }
    }
    if ("check" in parsed.data) {
      const synced = await filterSyncedGameIds(user.id, parsed.data.check);
      return NextResponse.json({ synced }, { headers: NO_STORE_HEADERS });
    }
    await markGamesSynced(user.id, parsed.data.mark);
    return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
  } catch (e) {
    console.error("[chess/game-puzzles/synced]", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed" },
      { status: 500 },
    );
  }
}
