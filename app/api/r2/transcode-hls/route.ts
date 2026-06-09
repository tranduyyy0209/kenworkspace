import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { R2_MOVIES_PREFIX } from "@/lib/r2-url";
import { transcodeR2VideoToHls } from "@/lib/watch-hls-transcode-server";

export const runtime = "nodejs";
export const maxDuration = 900;

function keyBelongsToUser(key: string, userId: string): boolean {
    const prefix = `${R2_MOVIES_PREFIX}${userId}/`;
    return key.startsWith(prefix) && !key.includes("..");
}

export async function POST(req: Request) {
    const user = await getAuthUser(req);
    if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const key = typeof body?.key === "string" ? body.key.trim() : "";
    if (!key || !keyBelongsToUser(key, user.id)) {
        return NextResponse.json({ error: "Invalid key" }, { status: 400 });
    }
    if (!/\.(mp4|m4v|mov)$/i.test(key)) {
        return NextResponse.json({ error: "HLS only supported for MP4/MOV sources" }, { status: 400 });
    }

    try {
        const result = await transcodeR2VideoToHls(key);
        if ("skipped" in result && result.skipped) {
            return NextResponse.json(result);
        }
        return NextResponse.json(result);
    }
    catch (e) {
        if (e instanceof Error && e.message === "R2_CLIENT_NOT_CONFIGURED") {
            return NextResponse.json(
                { error: "R2 not configured on server", code: "R2_CLIENT_NOT_CONFIGURED" },
                { status: 500 },
            );
        }
        console.error("r2 transcode-hls", e);
        return NextResponse.json({ error: "HLS transcode failed" }, { status: 500 });
    }
}
