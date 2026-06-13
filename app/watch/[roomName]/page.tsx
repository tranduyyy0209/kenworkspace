"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { useEffect } from "react";
import { useI18n } from "@/components/i18n-provider";
import { useWatchParty } from "@/lib/watch-party-context";
import { watchPathMatchesRoom } from "@/lib/watch-party-path";

export default function WatchRoomPage() {
    const { t } = useI18n();
    const params = useParams();
    const pathname = usePathname() ?? "";
    const roomSegment = typeof params.roomName === "string" ? params.roomName : "";
    const { requestJoin, connecting, error, session } = useWatchParty();

    useEffect(() => {
        if (!roomSegment) return;
        requestJoin(roomSegment);
    }, [roomSegment, requestJoin]);

    if (!roomSegment) {
        return (
            <p className="px-4 text-sm text-[#6B7280] dark:text-zinc-400">
                {t("meetsInvalidRoom")}{" "}
                <Link
                    href="/watch"
                    className="font-medium text-zinc-700 underline decoration-zinc-700/30 hover:text-zinc-800 dark:text-zinc-400 dark:decoration-zinc-400/30 dark:hover:text-zinc-300"
                >
                    {t("watchTogetherNav")}
                </Link>
            </p>
        );
    }

    if (session && watchPathMatchesRoom(pathname, session.displayName)) {
        return null;
    }

    if (error === "invalid_room") {
        return (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-6 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-100">
                <p className="font-medium">{t("meetsInvalidRoom")}</p>
                <Link href="/watch" className="mt-3 inline-block text-sm underline">
                    {t("watchTogetherNav")}
                </Link>
            </div>
        );
    }

    if (error === "no_url") {
        return (
            <div className="rounded-2xl border border-zinc-200 bg-zinc-50 px-4 py-6 text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900/40 dark:text-zinc-200">
                <p className="font-medium">{t("meetsMissingPublicUrl")}</p>
            </div>
        );
    }

    if (error) {
        return (
            <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-6 text-red-900 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-100">
                <p className="font-medium">{t("meetsTokenError")}</p>
                <p className="mt-1 text-sm opacity-90">{error}</p>
                <Link href="/watch" className="mt-3 inline-block text-sm underline">
                    {t("watchTogetherNav")}
                </Link>
            </div>
        );
    }

    if (connecting || !session) {
        return (
            <div className="flex flex-col items-center justify-center gap-2 py-16 text-[#6B7280] dark:text-zinc-400">
                <p className="text-sm">{t("meetsConnecting")}</p>
            </div>
        );
    }

    return null;
}
