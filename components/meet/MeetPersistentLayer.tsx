"use client";

import { useCallback, useState } from "react";
import { usePathname } from "next/navigation";
import { CallRoomSession } from "@/components/livekit/CallRoomSession";
import { useMeetCallOptional } from "@/lib/meet-call-context";
import { meetPathMatchesRoom } from "@/lib/meet-call-path";

const SHELL_FULL_OUTER =
    "fixed inset-0 z-20 flex min-h-0 flex-col bg-[#F6F7F9] dark:bg-[#0a0a0b]";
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
    const [isScreenSharing, setIsScreenSharing] = useState(false);
    const handleScreenShareChange = useCallback((enabled: boolean) => {
        setIsScreenSharing(enabled);
    }, []);

    if (!meet) return null;
    const { session } = meet;

    if (!session) {
        return null;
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
