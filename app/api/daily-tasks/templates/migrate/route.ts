import { NextResponse } from "next/server";
import { resolveIeltsGuestOrAuthUser } from "@/lib/resolve-ielts-guest-user";

/** POST /api/daily-tasks/templates/migrate — one-time schema/label migrations. */
export async function POST(req: Request) {
  const user = await resolveIeltsGuestOrAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const migrateUrl = new URL("/api/daily-tasks/templates", req.url);
  migrateUrl.searchParams.set("migrate", "1");

  const { GET } = await import("../route");
  return GET(
    new Request(migrateUrl.toString(), {
      headers: req.headers,
    }),
  );
}
