import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { buildR2PublicUrl, R2_MOVIES_PREFIX } from "@/lib/r2-url";
import {
    hlsManifestKeyFromVideoKey,
    WATCH_HLS_TRANSCODE_MIN_BYTES,
} from "@/lib/watch-hls-url";
import { r2ObjectExists } from "@/lib/watch-hls-transcode-server";
import { HeadObjectCommand } from "@aws-sdk/client-s3";
import { getR2Client } from "@/lib/r2-client";
import { R2_BUCKET } from "@/lib/r2-url";

export const runtime = "nodejs";

function isValidMoviesKey(key: string): boolean {
    return key.startsWith(R2_MOVIES_PREFIX) && !key.includes("..");
}

async function sourceObjectSize(key: string): Promise<number> {
    try {
        const client = getR2Client();
        const head = await client.send(
            new HeadObjectCommand({ Bucket: R2_BUCKET, Key: key }),
        );
        return head.ContentLength ?? 0;
    }
    catch {
        return 0;
    }
}

export async function GET(req: Request) {
    const user = await getAuthUser(req);
    if (!user) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const key = new URL(req.url).searchParams.get("key")?.trim() ?? "";
    if (!key || !isValidMoviesKey(key)) {
        return NextResponse.json({ error: "Invalid key" }, { status: 400 });
    }

    const manifestKey = hlsManifestKeyFromVideoKey(key);
    const exists = await r2ObjectExists(manifestKey);
    const size = exists ? 0 : await sourceObjectSize(key);

    return NextResponse.json({
        exists,
        hlsUrl: exists ? buildR2PublicUrl(manifestKey) : null,
        transcodeRecommended:
            !exists && size >= WATCH_HLS_TRANSCODE_MIN_BYTES,
        sourceBytes: size > 0 ? size : undefined,
    });
}
