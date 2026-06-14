"use client";

import { useCallback, useState } from "react";
import { usePathname } from "next/navigation";
import { MeetsMicPrecheck } from "@/components/livekit/MeetsMicPrecheck";
import { CallRoomSession } from "@/components/livekit/CallRoomSession";
import { useMeetCallOptional } from "@/lib/meet-call-context";
import { meetPathMatchesRoom } from "@/lib/meet-call-path";

const SHELL_FULL_OUTER =
    "absolute inset-0 z-20 flex min-h-0 flex-col bg-[#F6F7F9] dark:bg-[#0a0a0b]";
const SHELL_BACKGROUND =
    "pointer-events-none fixed left-0 top-0 h-px w-px overflow-hidden opacity-0";

const SHELL_FULL_INNER = "flex min-h-0 flex-1 flex-col";

/**
 * Giữ LiveKitRoom sống khi đổi route: full trên /call/:room khớp session,
 * ẩn nền ở màn khác (không unmount → không bị out phòng).
 *
 * Luôn một instance CallRoomSession — chỉ đổi vỏ bọc, không mount/unmount theo route.
 */
export function MeetPersistentLayer() {
    const pathname = usePathname() ?? "";
    const meet = useMeetCallOptional();
    if (!meet) return null;
    const { session, micPrecheckDone, setMicPrecheckDone } = meet;
    const [isScreenSharing, setIsScreenSharing] = useState(false);
    const handleScreenShareChange = useCallback((enabled: boolean) => {
        setIsScreenSharing(enabled);
    }, []);

    if (!session) {
        return null;
    }

    if (!micPrecheckDone) {
        return (
            <div
                className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm dark:bg-black/55"
                role="dialog"
                aria-modal="true"
                aria-label="Microphone check"
            >
                <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xl dark:border-white/10 dark:bg-zinc-900">
                    <MeetsMicPrecheck onReady={() => setMicPrecheckDone(true)} />
                </div>
            </div>
        );
    }

    const isFull = meetPathMatchesRoom(pathname, session.displayName);

    const sessionEl = (
        <CallRoomSession
            key={session.displayName}
            token={session.token}
            serverUrl={session.serverUrl}
            roomDisplayName={session.displayName}
            layout="full"
            onScreenShareChange={handleScreenShareChange}
        />
    );

    if (isFull) {
        return (
            <div className={SHELL_FULL_OUTER}>
                <div className={SHELL_FULL_INNER}>{sessionEl}</div>
            </div>
        );
    }

    // Screen-share: keep tree mounted but fully invisible (avoid capture loop).
    const hideForCapture = isScreenSharing;

    return (
        <div
            className={`${SHELL_BACKGROUND} ${hideForCapture ? "invisible" : ""}`}
            aria-hidden="true"
            data-meet-background="true"
        >
            {sessionEl}
        </div>
    );
}
