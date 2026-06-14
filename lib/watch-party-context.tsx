"use client";

import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
    type ReactNode,
} from "react";
import { authFetch } from "@/lib/auth-context";
import { WATCH_PROVIDER_PIN_KEY } from "@/lib/route-provider-pins";
import { MEETS_ROOM_NAME_RE } from "@/lib/meets-recent-rooms";

export type WatchPartySession = {
    token: string;
    serverUrl: string;
    displayName: string;
};

type WatchPartyContextValue = {
    session: WatchPartySession | null;
    connecting: boolean;
    error: string | null;
    requestJoin: (roomNameEncoded: string) => void;
    clearSession: () => void;
};

const WatchPartyContext = createContext<WatchPartyContextValue | null>(null);

function decodeRoomSegment(roomNameEncoded: string): string {
    try {
        return decodeURIComponent(roomNameEncoded);
    } catch {
        return roomNameEncoded;
    }
}

export function WatchPartyProvider({ children }: { children: ReactNode }) {
    const [session, setSession] = useState<WatchPartySession | null>(null);
    const [connecting, setConnecting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const fetchGen = useRef(0);
    const sessionRef = useRef(session);
    useEffect(() => {
        sessionRef.current = session;
    }, [session]);

    const serverUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL ?? "";

    const clearSession = useCallback(() => {
        fetchGen.current += 1;
        setSession(null);
        setConnecting(false);
        setError(null);
        try {
            sessionStorage.removeItem(WATCH_PROVIDER_PIN_KEY);
            window.dispatchEvent(new Event("watch-provider-unpin"));
        } catch {
            /* ignore */
        }
    }, []);

    const requestJoin = useCallback(
        (roomNameEncoded: string) => {
            const decoded = decodeRoomSegment(roomNameEncoded);

            if (!MEETS_ROOM_NAME_RE.test(decoded)) {
                setError("invalid_room");
                setSession(null);
                setConnecting(false);
                return;
            }

            if (!serverUrl) {
                setError("no_url");
                setSession(null);
                setConnecting(false);
                return;
            }

            const cur = sessionRef.current;
            if (cur?.displayName === decoded && cur.token) {
                return;
            }

            if (cur && cur.displayName !== decoded) {
                setSession(null);
            }

            setError(null);
            setConnecting(true);

            const gen = ++fetchGen.current;
            void (async () => {
                try {
                    const roomParam = encodeURIComponent(decoded);
                    const res = await authFetch(
                        `/api/livekit-token?room=${roomParam}`,
                    );
                    const data = (await res.json()) as {
                        token?: string;
                        error?: string;
                    };
                    if (gen !== fetchGen.current) return;
                    if (!res.ok) {
                        setError(data.error ?? `http_${res.status}`);
                        setConnecting(false);
                        setSession(null);
                        return;
                    }
                    if (!data.token) {
                        setError("no_token");
                        setConnecting(false);
                        setSession(null);
                        return;
                    }
                    setSession({
                        token: data.token,
                        serverUrl,
                        displayName: decoded,
                    });
                    setConnecting(false);
                } catch {
                    if (gen !== fetchGen.current) return;
                    setError("fetch_failed");
                    setConnecting(false);
                    setSession(null);
                }
            })();
        },
        [serverUrl],
    );

    useEffect(() => {
        if (session?.token && MEETS_ROOM_NAME_RE.test(session.displayName)) {
            try {
                sessionStorage.setItem(WATCH_PROVIDER_PIN_KEY, "1");
                window.dispatchEvent(new Event("watch-provider-pin"));
            } catch {
                /* ignore */
            }
        }
    }, [session]);

    const value = useMemo<WatchPartyContextValue>(
        () => ({
            session,
            connecting,
            error,
            requestJoin,
            clearSession,
        }),
        [session, connecting, error, requestJoin, clearSession],
    );

    return (
        <WatchPartyContext.Provider value={value}>
            {children}
        </WatchPartyContext.Provider>
    );
}

export function useWatchParty(): WatchPartyContextValue {
    const ctx = useContext(WatchPartyContext);
    if (!ctx) {
        throw new Error("useWatchParty must be used within WatchPartyProvider");
    }
    return ctx;
}

export function useWatchPartyOptional(): WatchPartyContextValue | null {
    return useContext(WatchPartyContext);
}
