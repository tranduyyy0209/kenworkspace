import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { assertDolphinAutomationHostAllowed } from "@/lib/dolphin/local-api-origin";
import {
  DOLPHIN_CLOUD_SYNC_MANUAL_STEPS,
  pushDolphinProfileDatadirToCloud,
  readDolphinProfileCloudSyncStatus,
} from "@/lib/dolphin/dolphin-cloud-sync";
import { authenticateDolphinLocalApi } from "@/lib/dolphin/local-api-start-profile";

export const runtime = "nodejs";

const bodySchema = z.object({
  profileId: z.string().trim().min(1).max(64),
});

/** Stop a running profile so Dolphin uploads datadir to cloud (sync must be ON in Anty UI). */
export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }
  const { profileId } = parsed.data;

  try {
    assertDolphinAutomationHostAllowed();
    await authenticateDolphinLocalApi();
    const cloudSync = await readDolphinProfileCloudSyncStatus(profileId);
    if (cloudSync.cloudSyncDisabled === true) {
      return NextResponse.json({
        ok: false,
        profileId,
        reason:
          "cloudSyncDisabled — enable Cloud synchronization in Dolphin Anty profile menu first.",
        manualSteps: DOLPHIN_CLOUD_SYNC_MANUAL_STEPS,
      });
    }
    const pushed = await pushDolphinProfileDatadirToCloud(profileId);
    if (!pushed.ok) {
      return NextResponse.json({
        ok: false,
        profileId,
        reason: pushed.reason,
      });
    }
    return NextResponse.json({
      ok: true,
      profileId,
      cloudSyncDisabled: cloudSync.cloudSyncDisabled,
      message:
        "Profile stopped — datadir upload to cloud queued (requires Cloud sync ON in Anty).",
    });
  } catch (err) {
    return NextResponse.json({
      ok: false,
      profileId,
      reason: err instanceof Error ? err.message : "Unknown error",
    });
  }
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    canEnableCloudSyncViaApi: false,
    manualSteps: DOLPHIN_CLOUD_SYNC_MANUAL_STEPS,
    envPushAfterLogin: "DOLPHIN_PUSH_PROFILE_TO_CLOUD=true",
  });
}
