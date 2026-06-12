import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getProfilePaymentCard,
  listProfilePaymentCards,
  upsertProfilePaymentCard,
} from "@/lib/dolphin/profile-payment-card-store";
import { getAuthUser } from "@/lib/get-auth-user";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";

export const runtime = "nodejs";

type Err = { ok: false; reason: string };

const querySchema = z.object({
  profileId: z.string().trim().min(1).max(64),
});

const upsertSchema = z.object({
  profileId: z.string().trim().min(1).max(64),
  profileName: z.string().trim().max(256).optional(),
  cardNumber: z.string().trim().min(4).max(32),
  cardExpiryDate: z.string().trim().min(4).max(16),
  cardCvv: z.string().trim().min(3).max(8),
});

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
        { ok: false, reason: "This tool is not available for your account." } satisfies Err,
        { status: 403 },
      ),
    };
  }
  return { user };
}

function cardPayload(
  stored: Awaited<ReturnType<typeof getProfilePaymentCard>>,
) {
  if (!stored) return null;
  return {
    profileId: stored.profileId,
    profileName: stored.profileName,
    cardNumber: stored.cardNumber,
    cardExpiryDate: stored.cardExpiryDate,
    cardCvv: stored.cardCvv,
    cardLine: stored.cardLine,
    updatedAt: stored.updatedAt,
  };
}

export async function GET(req: NextRequest) {
  const auth = await requirePreplyUser(req);
  if (auth.error) return auth.error;

  const profileId = req.nextUrl.searchParams.get("profileId")?.trim() ?? "";

  if (!profileId) {
    try {
      const cards = await listProfilePaymentCards();
      return NextResponse.json({
        ok: true,
        cards: cards.map((c) => cardPayload(c)!),
      });
    } catch (err) {
      const reason =
        err instanceof Error ? err.message : "Failed to load saved cards.";
      return NextResponse.json({ ok: false, reason } satisfies Err, {
        status: 502,
      });
    }
  }

  const parsed = querySchema.safeParse({ profileId });
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, reason: "Invalid profile id." } satisfies Err,
      { status: 400 },
    );
  }

  try {
    const stored = await getProfilePaymentCard(parsed.data.profileId);
    return NextResponse.json({ ok: true, card: cardPayload(stored) });
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Failed to load card.";
    return NextResponse.json({ ok: false, reason } satisfies Err, { status: 502 });
  }
}

export async function PUT(req: NextRequest) {
  const auth = await requirePreplyUser(req);
  if (auth.error) return auth.error;

  const body: unknown = await req.json().catch(() => null);
  const parsed = upsertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, reason: "Invalid card payload." } satisfies Err,
      { status: 400 },
    );
  }

  try {
    await upsertProfilePaymentCard({
      profileId: parsed.data.profileId,
      profileName: parsed.data.profileName,
      cardNumber: parsed.data.cardNumber,
      cardExpiryDate: parsed.data.cardExpiryDate,
      cardCvv: parsed.data.cardCvv,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Failed to save card.";
    return NextResponse.json({ ok: false, reason } satisfies Err, { status: 502 });
  }
}
