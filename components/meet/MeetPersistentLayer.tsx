"use client";

import { useCallback, useState } from "react";
import { usePathname } from "next/navigation";
import { MeetsMicPrecheck } from "@/components/livekit/MeetsMicPrecheck";
import { CallRoomSession } from "@/components/livekit/CallRoomSession";
import { useMeetCall } from "@/lib/meet-call-context";
import { meetPathMatchesRoom } from "@/lib/meet-call-path";

const SHELL_FULL_OUTER =
    "absolute inset-0 z-20 flex min-h-0 flex-col bg-[#F6F7F9] dark:bg-[#0a0a0b]";
const SHELL_FULL_INNER = "flex min-h-0 flex-1 flex-col";

export function MeetPersistentLayer() {
    const pathname = usePathname() ?? "";
    const { session, micPrecheckDone, setMicPrecheckDone } = useMeetCall();
    const [, setIsScreenSharing] = useState(false);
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

    if (!isFull) {
        return null;
    }

    return (
        <div className={SHELL_FULL_OUTER}>
            <div className={SHELL_FULL_INNER}>
                <CallRoomSession
                    key={session.displayName}
                    token={session.token}
                    serverUrl={session.serverUrl}
                    roomDisplayName={session.displayName}
                    layout="full"
                    onScreenShareChange={handleScreenShareChange}
                />
            </div>
        </div>
    );
}
