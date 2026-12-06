import { NextResponse } from "next/server";
import { z } from "zod";
import { NO_STORE_HEADERS } from "@/lib/chess/puzzles-api/constants";
import { isTacticsTableMissing, listTactics } from "@/lib/chess/tactics/repo";
import { getAuthUser } from "@/lib/get-auth-user";
import { TACTIC_RATING_BAND } from "@/lib/chess/tactics/rating";

/**
 * GET /api/chess/tactics?themes=fork,mateIn2&owner=me|opp&status=unsolved|solved|all&band=target|all
 *                       &sort=newest|random|hardest&limit=&offset=
 *
 * Tactics from my games, with per-label counts for the filter sidebar.
 */
const QuerySchema = z.object({
  themes: z
    .string()
    .optional()
    .transform((s) => (s ?? "").split(",").map((t) => t.trim()).filter((t) => /^[a-zA-Z0-9]+$/.test(t))),
  owner: z.enum(["me", "opp"]).optional(),
  band: z.enum(["target", "all"]).optional().default("target"),
  status: z.enum(["unsolved", "solved", "all"]).optional().default("unsolved"),
  sort: z.enum(["newest", "random", "hardest"]).optional().default("newest"),
  limit: z
    .string()
    .optional()
    .transform((s) => {
      const n = Number.parseInt(s ?? "", 10);
      return Number.isFinite(n) ? Math.min(100, Math.max(1, n)) : 24;
    }),
  offset: z
    .string()
    .optional()
    .transform((s) => {
      const n = Number.parseInt(s ?? "", 10);
      return Number.isFinite(n) ? Math.max(0, n) : 0;
    }),
});

export async function GET(req: Request): Promise<NextResponse> {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = QuerySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid query", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  }
  const q = parsed.data;
  try {
    const out = await listTactics(user.id, {
      themes: q.themes,
      rating: q.band === "target" ? TACTIC_RATING_BAND : null,
      owner: q.owner ?? null,
      status: q.status,
      sort: q.sort,
      limit: q.limit,
      offset: q.offset,
    });
    return NextResponse.json(out, { headers: NO_STORE_HEADERS });
  } catch (e) {
    if (isTacticsTableMissing(e)) {
      return NextResponse.json(
        { items: [], total: 0, counts: {}, all: 0, progress: { solved: 0, total: 0 }, needsMigration: true },
        { headers: NO_STORE_HEADERS },
      );
    }
    console.error("[chess/tactics] GET", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed to load tactics" }, { status: 500 });
  }
}
