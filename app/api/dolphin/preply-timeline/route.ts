import { NextResponse, type NextRequest } from "next/server";
import {
  parsePreplyTimelineDocument,
  preplyTimelineDocumentSchema,
} from "@/lib/dolphin/preply-timeline";
import {
  getSharedPreplyTimeline,
  upsertSharedPreplyTimeline,
} from "@/lib/dolphin/preply-timeline-db";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export const runtime = "nodejs";

type OkGet = {
  ok: true;
  data: unknown | null;
  updatedAt: string | null;
};
type OkPut = { ok: true; updatedAt: string };
type Err = { ok: false; reason: string };

async function requirePreplyUser(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) {
    return {
      error: NextResponse.json(
        { ok: false, reason: "Sign in required." } satisfies Err,
        { status: 401 },
      ),
    };
  }
  if (!userHasPreplyFeatureAccess(user.username)) {
    return {
      error: NextResponse.json(
        {
          ok: false,
          reason: "This tool is not available for your account.",
        } satisfies Err,
        { status: 403 },
      ),
    };
  }
  return { user };
}

export async function GET(req: NextRequest) {
  const auth = await requirePreplyUser(req);
  if (auth.error) return auth.error;

  try {
    const row = await getSharedPreplyTimeline();
    const data = row.phases
      ? parsePreplyTimelineDocument(row.phases)
      : null;
    return NextResponse.json({
      ok: true,
      data,
      updatedAt: row.updatedAt,
    } satisfies OkGet);
  } catch (err) {
    const detail = err instanceof Error ? err.message : "DB error";
    return NextResponse.json(
      { ok: false, reason: `DB error: ${detail}` } satisfies Err,
      { status: 502 },
    );
  }
}

export async function PUT(req: NextRequest) {
  const auth = await requirePreplyUser(req);
  if (auth.error) return auth.error;

  const body: unknown = await req.json().catch(() => null);
  const normalized = parsePreplyTimelineDocument(body);
  if (!normalized) {
    return NextResponse.json(
      { ok: false, reason: "Invalid timeline payload." } satisfies Err,
      { status: 400 },
    );
  }

  const parsed = preplyTimelineDocumentSchema.safeParse(normalized);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, reason: "Invalid timeline payload." } satisfies Err,
      { status: 400 },
    );
  }

  try {
    const updatedAt = await upsertSharedPreplyTimeline(parsed.data);
    return NextResponse.json({ ok: true, updatedAt } satisfies OkPut);
  } catch (err) {
    const detail = err instanceof Error ? err.message : "DB error";
    return NextResponse.json(
      { ok: false, reason: `DB error: ${detail}` } satisfies Err,
      { status: 502 },
    );
  }
}
