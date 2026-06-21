import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";
import { supabaseForUserData } from "@/lib/supabase-server";

export const runtime = "nodejs";

const draftSchema = z
  .object({
    useExistingProfiles: z.boolean().optional(),
    namePrefix: z.string().optional(),
    startIndex: z.number().int().optional(),
    tag: z.string().optional(),
    proxiesText: z.string().optional(),
    profileNamesText: z.string().optional(),
    notesText: z.string().optional(),
    notesMailProvider: z.enum(["gmail", "hotmail"]).optional(),
    preplyRefLinksText: z.string().optional(),
    selectedTutorProfileId: z.string().optional(),
    lessonStartInput: z.string().optional(),
    selectedFarmProfileId: z.string().optional(),
    studentProfileId: z.string().optional(),
    studentCatalogSendInput: z.string().optional(),
    studentSendInput: z.string().optional(),
    cardNumber: z.string().optional(),
    cardExpiryDate: z.string().optional(),
    cardCvv: z.string().optional(),
    bookSecondTrialFromCatalog: z.boolean().optional(),
    profileGeoRegion: z.enum(["vn", "us", "random"]).optional(),
  })
  .passthrough();

type Draft = z.infer<typeof draftSchema>;

type OkGet = { ok: true; draft: Draft | null };
type OkPost = { ok: true };
type Err = { ok: false; reason: string };

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json(
      { ok: false, reason: "Sign in required." } satisfies Err,
      { status: 401 },
    );
  }
  if (!userHasPreplyFeatureAccess(user.username)) {
    return NextResponse.json(
      { ok: false, reason: "This tool is not available for your account." } satisfies Err,
      { status: 403 },
    );
  }

  const db = supabaseForUserData();
  const { data, error } = await db
    .from("dolphin_bulk_create_drafts")
    .select("draft")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { ok: false, reason: `DB error: ${error.message}` } satisfies Err,
      { status: 502 },
    );
  }

  const raw: unknown = data?.draft ?? null;
  const parsed = raw ? draftSchema.safeParse(raw) : null;
  return NextResponse.json({
    ok: true,
    draft: parsed?.success ? parsed.data : null,
  } satisfies OkGet);
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json(
      { ok: false, reason: "Sign in required." } satisfies Err,
      { status: 401 },
    );
  }
  if (!userHasPreplyFeatureAccess(user.username)) {
    return NextResponse.json(
      { ok: false, reason: "This tool is not available for your account." } satisfies Err,
      { status: 403 },
    );
  }

  const body: unknown = await req.json().catch(() => null);
  const parsed = draftSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, reason: "Invalid draft payload." } satisfies Err,
      { status: 400 },
    );
  }

  const db = supabaseForUserData();
  const { error } = await db.from("dolphin_bulk_create_drafts").upsert(
    {
      user_id: user.id,
      draft: parsed.data,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );
  if (error) {
    return NextResponse.json(
      { ok: false, reason: `DB error: ${error.message}` } satisfies Err,
      { status: 502 },
    );
  }
  return NextResponse.json({ ok: true } satisfies OkPost);
}

