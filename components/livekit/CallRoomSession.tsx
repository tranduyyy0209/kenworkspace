"use client";

import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
    LiveKitRoom,
    RoomAudioRenderer,
    StartAudio,
    useLocalParticipant,
    useParticipants,
    useRoomContext,
} from "@livekit/components-react";
import { ConnectionState, RoomEvent, VideoPresets, type RemoteParticipant } from "livekit-client";
import { useI18n } from "@/components/i18n-provider";
import { CallChatPanel } from "@/components/livekit/CallChatPanel";
import { CallControls } from "@/components/livekit/CallControls";
import { CallRoomHeader } from "@/components/livekit/CallRoomHeader";
import { MeetLeaveConfirmModal } from "@/components/livekit/MeetLeaveConfirmModal";
import { MeetingEndedModal } from "@/components/livekit/MeetingEndedModal";
import { CallVideoGrid } from "@/components/livekit/CallVideoGrid";
import { MEETS_LIVEKIT_ROOM_OPTIONS } from "@/lib/meets-livekit-options";
import { useMeetCall } from "@/lib/meet-call-context";
import { formatMmSs } from "@/lib/meets-format";
import { useMeetsLocalRecording } from "@/lib/use-meets-local-recording";
import { useMeetsCamera1080Resolution } from "@/lib/use-meets-camera-resolution";
import { isLocalMacAudioClientHost } from "@/lib/local-mac-audio-access";

type Props = {
    token: string;
    serverUrl: string;
    roomDisplayName: string;
    layout: "full";
    onScreenShareChange?: (enabled: boolean) => void;
};

const START_AUDIO_BTN_CLASS =
    "rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 shadow-sm";


const STAGE_VIGNETTE =
    "call-meet-stage-fill relative z-0 flex min-h-0 flex-1 flex-col after:pointer-events-none after:absolute after:inset-0 after:z-[2] after:rounded-xl after:shadow-[inset_0_0_48px_rgba(0,0,0,0.05)]";

// 360–400 px is the comfortable width band for chat — narrower truncates
// filenames and hides the input cursor while typing Vietnamese. Stays
// mounted and animates `max-width` from 0 → 400 px on open so we get a
// 200 ms slide-in without unmounting the chat (which would lose draft
// state and re-fire the empty-state animation each toggle).
//
// `h-full` is only applied at lg+ (flex-row context). At md (tablet,
// flex-col context) we cap the height so the chat doesn't blow out the
// column layout. lg:max-h-none removes the cap once we switch to flex-row.
const CHAT_DESKTOP_BASE =
    "hidden min-h-0 shrink-0 flex-col overflow-hidden rounded-xl bg-white shadow-sm transition-[max-width,opacity,border-width] duration-200 ease-out md:flex md:max-h-[min(42vh,360px)] lg:h-full lg:max-h-none";
const CHAT_DESKTOP_OPEN = "w-full max-w-[400px] border border-zinc-200 opacity-100";
const CHAT_DESKTOP_CLOSED = "w-0 max-w-0 border-0 opacity-0";

// Full-width on phone (< sm) so no video bleeds through the backdrop;
// capped at 320 px on wider phones / tablets where a full-screen drawer
// would feel jarring. Uses dvh so mobile browser chrome doesn't clip content.
const MOBILE_CHAT_DRAWER =
    "relative z-10 flex h-[100dvh] w-full sm:w-80 flex-col overflow-hidden border-l border-zinc-200 bg-white shadow-[0_12px_40px_rgba(15,23,42,0.12)] animate-in slide-in-from-right duration-200 ease-out";

// ── Participant join/leave chime (Web Audio API, no audio files) ─────────────

/**
 * Play a short two-tone chime.
 * join=true  → ascending  (low → high): someone entered
 * join=false → descending (high → low): someone left
 */
function playParticipantChime(join: boolean) {
    try {
        const ctx = new AudioContext();
        const freqs = join ? [440, 880] : [880, 440];
        freqs.forEach((freq, i) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.type = "sine";
            osc.frequency.value = freq;
            const start = ctx.currentTime + i * 0.18;
            gain.gain.setValueAtTime(0, start);
            gain.gain.linearRampToValueAtTime(0.18, start + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
            osc.start(start);
            osc.stop(start + 0.22);
        });
        // Close context after the last note finishes
        setTimeout(() => ctx.close(), 600);
    } catch {
        // AudioContext blocked or not supported — silently skip
    }
}

/** Fire chimes on remote participant join/leave, skipping the initial roster. */
function useMeetParticipantChime() {
    const room = useRoomContext();
    const initializedRef = useRef(false);

    useEffect(() => {
        // Wait one tick after the room is connected before arming the listeners,
        // so the initial participant list doesn't trigger a flood of chimes.
        const arm = () => {
            if (initializedRef.current) return;
            initializedRef.current = true;

            const onJoin = (_p: RemoteParticipant) => playParticipantChime(true);
            const onLeave = (_p: RemoteParticipant) => playParticipantChime(false);

            room.on(RoomEvent.ParticipantConnected, onJoin);
            room.on(RoomEvent.ParticipantDisconnected, onLeave);

            return () => {
                room.off(RoomEvent.ParticipantConnected, onJoin);
                room.off(RoomEvent.ParticipantDisconnected, onLeave);
            };
        };

        if (room.state === ConnectionState.Connected) {
            return arm();
        }

        room.once(RoomEvent.Connected, arm);
        return () => {
            room.off(RoomEvent.Connected, arm);
        };
    }, [room]);
}

function CallRoomInner({
    roomDisplayName,
    onScreenShareChange,
}: {
    roomDisplayName: string;
    onScreenShareChange?: (enabled: boolean) => void;
}) {
    const { t } = useI18n();
    const router = useRouter();
    const { clearSession } = useMeetCall();
    const room = useRoomContext();
    const { isScreenShareEnabled } = useLocalParticipant();
    const participants = useParticipants();
    const stageRef = useRef<HTMLDivElement>(null);
    const [isStageFullscreen, setIsStageFullscreen] = useState(false);
    const [chatOpen, setChatOpen] = useState(false);
    const [meetingEndedOpen, setMeetingEndedOpen] = useState(false);
    const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);

    const {
        isRecording,
        recordingElapsedSec,
        busyRec,
        startRecording,
        stopRecording,
        pendingRecording,
        clearPendingRecording,
    } = useMeetsLocalRecording(roomDisplayName);

    useMeetsCamera1080Resolution();
    useMeetParticipantChime();

    useEffect(() => {
        if (!isLocalMacAudioClientHost()) return;
        void fetch("/api/blackhole-feed", { method: "POST" });
        return () => {
            void fetch("/api/blackhole-feed", { method: "DELETE" });
        };
    }, []);

    useEffect(() => {
        onScreenShareChange?.(isScreenShareEnabled);
    }, [isScreenShareEnabled, onScreenShareChange]);

    useEffect(() => {
        const onFs = () => {
            setIsStageFullscreen(document.fullscreenElement === stageRef.current);
        };
        document.addEventListener("fullscreenchange", onFs);
        return () => document.removeEventListener("fullscreenchange", onFs);
    }, []);

    const toggleStageFullscreen = useCallback(() => {
        const el = stageRef.current;
        if (!el) {
            return;
        }
        if (document.fullscreenElement === el) {
            void document.exitFullscreen();
        }
        else {
            void el.requestFullscreen();
        }
    }, []);

    const beginLeave = useCallback(async () => {
        if (document.fullscreenElement === stageRef.current) {
            try {
                await document.exitFullscreen();
            }
            catch {
                /* ignore */
            }
        }
        if (isRecording) {
            await stopRecording();
        }
        await room.disconnect();
        setMeetingEndedOpen(true);
    }, [room, isRecording, stopRecording]);

    const requestLeave = useCallback(() => {
        setLeaveConfirmOpen(true);
    }, []);

    const confirmLeave = useCallback(() => {
        setLeaveConfirmOpen(false);
        void beginLeave();
    }, [beginLeave]);

    const finishLeaveToHub = useCallback(() => {
        clearPendingRecording();
        setMeetingEndedOpen(false);
        clearSession();
        router.push("/call");
    }, [router, clearPendingRecording, clearSession]);

    const toggleChat = useCallback(() => {
        setChatOpen((o) => !o);
    }, []);

    const closeMobileChat = useCallback(() => {
        setChatOpen(false);
    }, []);

    const onRecordToggle = useCallback(() => {
        if (isRecording) {
            void stopRecording();
        }
        else {
            void startRecording();
        }
    }, [isRecording, startRecording, stopRecording]);

    const recordingUi = useMemo(
        () => ({
            isRecording,
            recordingElapsedSec,
            recordBusy: busyRec !== null,
            onRecordToggle,
        }),
        [isRecording, recordingElapsedSec, busyRec, onRecordToggle],
    );

    const desktopChatClass = useMemo(
        () => `${CHAT_DESKTOP_BASE} ${chatOpen ? CHAT_DESKTOP_OPEN : CHAT_DESKTOP_CLOSED}`,
        [chatOpen],
    );

    const count = participants.length;
    const peopleLabel =
        count === 1 ? t("meetsPeopleOne") : t("meetsPeopleMany").replace("{n}", String(count));

    return (
        <div className="relative flex min-h-0 w-full flex-1 flex-col bg-[#f9fafb] text-zinc-900">
            <CallRoomHeader
                roomDisplayName={roomDisplayName}
                isPresenting={isScreenShareEnabled}
                onLeaveClick={requestLeave}
            />
            <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 pb-4 pt-3 sm:gap-5 sm:px-5 sm:pb-5 sm:pt-4 lg:flex-row lg:items-stretch">
                <div
                    ref={stageRef}
                    className="call-meet-video-stage relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm"
                >
                    <RoomAudioRenderer />
                    {isRecording ? (
                        <div
                            className="pointer-events-none absolute left-2.5 top-2.5 z-40 flex items-center gap-1.5 rounded-md bg-red-600/90 px-2 py-1 text-[11px] font-semibold text-white shadow-sm backdrop-blur-sm sm:left-3 sm:top-3"
                            role="status"
                            aria-live="polite"
                        >
                            <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-white" />
                            <span className="font-mono tabular-nums">REC {formatMmSs(recordingElapsedSec)}</span>
                        </div>
                    ) : null}
                    <div className={STAGE_VIGNETTE}>
                        <div className="absolute right-2 top-2 z-30 sm:right-3 sm:top-3">
                            <StartAudio label={t("meetsStartAudioLabel")} className={START_AUDIO_BTN_CLASS} />
                        </div>
                        <div className="relative z-0 flex min-h-0 flex-1 flex-col">
                            <CallVideoGrid />
                        </div>
                    </div>
                    <div
                        className="pointer-events-none absolute left-0 right-0 z-50 flex justify-center px-3"
                        style={{ bottom: "max(0.75rem, env(safe-area-inset-bottom, 0px))" }}
                    >
                        <CallControls
                            recording={recordingUi}
                            chatOpen={chatOpen}
                            onToggleChat={toggleChat}
                            onLeave={requestLeave}
                            isFullscreen={isStageFullscreen}
                            onToggleFullscreen={toggleStageFullscreen}
                            idleContainerRef={stageRef}
                        />
                    </div>
                </div>

                <CallChatPanel
                    variant="watch"
                    roomDisplayName={roomDisplayName}
                    className={desktopChatClass}
                    onToggle={toggleChat}
                />
            </div>

            {chatOpen && typeof document !== "undefined"
                ? createPortal(
                    <div className="fixed inset-0 z-[200] flex justify-end bg-zinc-900/40 backdrop-blur-[2px] md:hidden">
                        <button
                            type="button"
                            className="absolute inset-0 cursor-default"
                            aria-label={t("meetsToggleChatHide")}
                            onClick={closeMobileChat}
                        />
                        <div
                            className={MOBILE_CHAT_DRAWER}
                            onClick={(e) => e.stopPropagation()}
                            role="dialog"
                            aria-label={t("meetsChatTitle")}
                        >
                            <CallChatPanel
                                variant="watch"
                                fillHeight
                                roomDisplayName={roomDisplayName}
                                className="rounded-none border-0"
                                onToggle={closeMobileChat}
                            />
                        </div>
                    </div>,
                    document.body,
                )
                : null}

            <MeetingEndedModal
                roomDisplayName={roomDisplayName}
                open={meetingEndedOpen}
                onDismiss={finishLeaveToHub}
                pendingRecording={pendingRecording}
            />

            <MeetLeaveConfirmModal
                open={leaveConfirmOpen}
                onCancel={() => setLeaveConfirmOpen(false)}
                onConfirm={confirmLeave}
            />
        </div>
    );
}

export function CallRoomSession({
    token,
    serverUrl,
    roomDisplayName,
    onScreenShareChange,
}: Props) {
    return (
        <LiveKitRoom
            token={token}
            serverUrl={serverUrl}
            connect
            audio
            video={{ resolution: VideoPresets.h720.resolution }}
            options={MEETS_LIVEKIT_ROOM_OPTIONS}
            data-lk-theme="default"
            className="!text-inherit flex min-h-0 w-full flex-1 flex-col text-zinc-900"
        >
            <CallRoomInner
                roomDisplayName={roomDisplayName}
                onScreenShareChange={onScreenShareChange}
            />
        </LiveKitRoom>
    );
}
