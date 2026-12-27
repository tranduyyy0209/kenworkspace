"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode, } from "react";
import { dedupeClientFetch } from "@/lib/client-api-dedupe";
import { bustShellInit, fetchShellInit } from "@/lib/shell-init";
import { installFriendlyJsonErrors } from "@/lib/friendly-json-errors";
export type AuthUser = {
    id: string;
    username: string;
    email?: string | null;
    /** False until the user has set a password (e.g. invited or legacy account). */
    hasPassword?: boolean;
    avatarUrl?: string | null;
};
const AUTH_TOKEN_KEY = "ken-auth-token";
const AUTH_USER_KEY = "ken-auth-user";
function getStored(): {
    token: string | null;
    user: AuthUser | null;
} {
    if (typeof window === "undefined")
        return { token: null, user: null };
    const token = window.localStorage.getItem(AUTH_TOKEN_KEY);
    let user: AuthUser | null = null;
    try {
        const raw = window.localStorage.getItem(AUTH_USER_KEY);
        if (raw)
            user = JSON.parse(raw) as AuthUser;
    }
    catch {
    }
    return { token, user };
}
export function getLastStoredUsername(): string | null {
    return getStored().user?.username ?? null;
}
export function getAuthToken(): string | null {
    return getStored().token;
}
/**
 * Every request from this app to its own /api/ routes carries the login token,
 * even when a call site uses plain fetch(). Many IELTS calls (Speaking upload,
 * scoring, sample answers, examiner…) forgot it: they only worked in local dev,
 * where AI routes skip the login check, and failed on Netlify as "OpenAI
 * features are limited to authorized accounts".
 */
function installAuthFetch(): void {
    if (typeof window === "undefined")
        return;
    const w = window as Window & { __kenAuthFetch?: boolean };
    if (w.__kenAuthFetch)
        return;
    w.__kenAuthFetch = true;
    const original = window.fetch.bind(window);
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
        try {
            const token = window.localStorage.getItem(AUTH_TOKEN_KEY);
            if (token) {
                const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
                const url = new URL(rawUrl, window.location.href);
                if (url.origin === window.location.origin && url.pathname.startsWith("/api/")) {
                    if (input instanceof Request && !init) {
                        if (!input.headers.has("Authorization")) {
                            const headers = new Headers(input.headers);
                            headers.set("Authorization", `Bearer ${token}`);
                            return original(new Request(input, { headers }));
                        }
                    }
                    else {
                        const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
                        if (!headers.has("Authorization")) {
                            headers.set("Authorization", `Bearer ${token}`);
                            return original(input, { ...init, headers });
                        }
                    }
                }
            }
        }
        catch {
            /* fall through to the plain request */
        }
        return original(input, init);
    };
}
installAuthFetch();
installFriendlyJsonErrors();
export function getAuthHeaders(): Record<string, string> {
    const token = getAuthToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
}
let onSessionExpired: (() => void) | null = null;
function setSessionExpiredHandler(fn: (() => void) | null) {
    onSessionExpired = fn;
}
export async function authFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const hadToken = Boolean(getAuthToken());
    const res = await fetch(input, {
        ...init,
        headers: { ...getAuthHeaders(), ...(init?.headers as Record<string, string>) },
    });
    // Only treat 401 as session death when we sent a token — avoid login modal spam on public pages.
    if (res.status === 401 && hadToken) {
        onSessionExpired?.();
    }
    return res;
}
type AuthModalStartMode = "login" | "register" | "forgot";

// Auth state — changes only on sign-in/sign-out/avatar bump.
type AuthContextValue = {
    user: AuthUser | null;
    isLoading: boolean;
    refreshUser: () => Promise<void>;
    signIn: (login: string, password: string) => Promise<{ error: Error | null; user: AuthUser | null }>;
    signUp: (username: string, email: string, password: string, confirmPassword: string) => Promise<{ error: Error | null }>;
    signOut: () => void;
    avatarDisplayRev: number;
    bumpAvatarDisplay: () => void;
};

// Modal state — changes every time the auth dialog opens/closes.
// Kept separate so opening the modal doesn't re-render the whole tree.
type AuthModalContextValue = {
    authModalOpen: boolean;
    authModalStartMode: AuthModalStartMode;
    authModalBlocking: boolean;
    openAuthModal: (options?: { blocking?: boolean }) => void;
    openAuthModalForgotPassword: (options?: { prefillEmail?: string | null }) => void;
    forgotPasswordPrefillEmail: string | null;
    closeAuthModal: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);
const AuthModalContext = createContext<AuthModalContextValue | null>(null);
export function getDisplayName(user: AuthUser | null): string {
    return user?.username ?? "";
}
export function AuthProvider({ children }: {
    children: ReactNode;
}) {
    const [user, setUserState] = useState<AuthUser | null>(null);
    // Unchanged profile: keep the same object, or every page reloads its data for nothing.
    const setUser = useCallback((next: AuthUser | null) => {
        setUserState((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    }, []);
    const [isLoading, setIsLoading] = useState(true);
    const [authModalOpen, setAuthModalOpen] = useState(false);
    const [authModalStartMode, setAuthModalStartMode] = useState<AuthModalStartMode>("login");
    const [authModalBlocking, setAuthModalBlocking] = useState(false);
    const [forgotPasswordPrefillEmail, setForgotPasswordPrefillEmail] = useState<string | null>(null);
    const [avatarDisplayRev, setAvatarDisplayRev] = useState(0);
    const bumpAvatarDisplay = useCallback(() => {
        setAvatarDisplayRev((r) => r + 1);
    }, []);
    type MeResult =
        | { ok: true; user: AuthUser }
        | { ok: false; clearAuth: boolean };

    const fetchMe = useCallback(async (token: string): Promise<MeResult> => {
        try {
            const res = await dedupeClientFetch("/api/auth/me", {
                headers: { Authorization: `Bearer ${token}` },
                signal: AbortSignal.timeout(25_000),
            });
            if (res.status === 401)
                return { ok: false, clearAuth: true };
            // DB overloaded / gateway — keep token; user stays “logged in” from cached profile.
            if (res.status === 503 || res.status === 502 || res.status === 504)
                return { ok: false, clearAuth: false };
            if (!res.ok)
                return { ok: false, clearAuth: false };
            const data = await res.json();
            return { ok: true, user: data.user as AuthUser };
        }
        catch {
            return { ok: false, clearAuth: false };
        }
    }, []);
    const refreshUser = useCallback(async () => {
        if (typeof window === "undefined")
            return;
        const token = window.localStorage.getItem(AUTH_TOKEN_KEY);
        if (!token)
            return;
        const r = await fetchMe(token);
        if (r.ok) {
            setUser(r.user);
            window.localStorage.setItem(AUTH_USER_KEY, JSON.stringify(r.user));
        }
        else if (r.clearAuth) {
            window.localStorage.removeItem(AUTH_TOKEN_KEY);
            window.localStorage.removeItem(AUTH_USER_KEY);
            setUser(null);
        }
    }, [fetchMe, setUser]);
    useEffect(() => {
        const { token, user: storedUser } = getStored();
        if (!token) {
            setUser(null);
            setIsLoading(false);
            return;
        }
        if (storedUser)
            setUser(storedUser);
        setIsLoading(false);

        const run = () => {
            void fetchShellInit()
                .then((data) => {
                    if (data.user) {
                        setUser(data.user);
                        if (typeof window !== "undefined")
                            window.localStorage.setItem(AUTH_USER_KEY, JSON.stringify(data.user));
                        return;
                    }
                    return fetchMe(token).then((r) => {
                        if (r.ok) {
                            setUser(r.user);
                            if (typeof window !== "undefined")
                                window.localStorage.setItem(AUTH_USER_KEY, JSON.stringify(r.user));
                        } else if (r.clearAuth && typeof window !== "undefined") {
                            setUser(null);
                            window.localStorage.removeItem(AUTH_TOKEN_KEY);
                            window.localStorage.removeItem(AUTH_USER_KEY);
                        }
                    });
                })
                .catch(() => {});
        };

        if (typeof window.requestIdleCallback === "function") {
            const id = window.requestIdleCallback(run, { timeout: 4_000 });
            return () => window.cancelIdleCallback(id);
        }
        const t = window.setTimeout(run, 50);
        return () => window.clearTimeout(t);
    }, [fetchMe, setUser]);
    const signIn = useCallback(async (login: string, password: string) => {
        const res = await fetch("/api/auth/signin", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                login: login.trim(),
                password,
            }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            return { error: new Error(data.error ?? "Sign in failed"), user: null };
        }
        const token = data.token as string;
        const user = data.user as AuthUser;
        if (typeof window !== "undefined") {
            window.localStorage.setItem(AUTH_TOKEN_KEY, token);
            window.localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
        }
        setUser(user);
        return { error: null, user };
    }, [setUser]);
    const signUp = useCallback(async (username: string, email: string, password: string, confirmPassword: string) => {
        const res = await fetch("/api/auth/signup", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                username: username.trim().toLowerCase(),
                email: email.trim(),
                password,
                confirmPassword,
            }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            return { error: new Error(data.error ?? "Sign up failed") };
        }
        const token = data.token as string;
        const user = data.user as AuthUser;
        if (typeof window !== "undefined") {
            window.localStorage.setItem(AUTH_TOKEN_KEY, token);
            window.localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
        }
        setUser(user);
        return { error: null };
    }, [setUser]);
    const signOut = useCallback(() => {
        setUser(null);
        bustShellInit();
        setAuthModalOpen(false);
        setAuthModalBlocking(false);
        setAuthModalStartMode("login");
        if (typeof window !== "undefined") {
            window.localStorage.removeItem(AUTH_TOKEN_KEY);
            window.localStorage.removeItem(AUTH_USER_KEY);
        }
    }, [setUser]);
    const openAuthModal = useCallback((options?: { blocking?: boolean }) => {
        setForgotPasswordPrefillEmail(null);
        setAuthModalStartMode("login");
        setAuthModalBlocking(Boolean(options?.blocking));
        setAuthModalOpen(true);
    }, []);
    const openAuthModalForgotPassword = useCallback((options?: { prefillEmail?: string | null }) => {
        const e = options?.prefillEmail?.trim();
        setForgotPasswordPrefillEmail(e || null);
        setAuthModalStartMode("forgot");
        setAuthModalBlocking(false);
        setAuthModalOpen(true);
    }, []);
    const closeAuthModal = useCallback(() => {
        setAuthModalOpen(false);
        setAuthModalBlocking(false);
        setForgotPasswordPrefillEmail(null);
    }, []);
    const handleSessionExpired = useCallback(() => {
        if (typeof window !== "undefined") {
            window.localStorage.removeItem(AUTH_TOKEN_KEY);
            window.localStorage.removeItem(AUTH_USER_KEY);
        }
        setUser(null);
        setAuthModalStartMode("login");
        setAuthModalBlocking(false);
        setAuthModalOpen(true);
    }, [setUser]);
    useEffect(() => {
        setSessionExpiredHandler(handleSessionExpired);
        return () => setSessionExpiredHandler(null);
    }, [handleSessionExpired]);
    const authValue: AuthContextValue = useMemo(() => ({
        user,
        isLoading,
        refreshUser,
        signIn,
        signUp,
        signOut,
        avatarDisplayRev,
        bumpAvatarDisplay,
    }), [user, isLoading, refreshUser, signIn, signUp, signOut, avatarDisplayRev, bumpAvatarDisplay]);

    const modalValue: AuthModalContextValue = useMemo(() => ({
        authModalOpen,
        authModalStartMode,
        authModalBlocking,
        openAuthModal,
        openAuthModalForgotPassword,
        forgotPasswordPrefillEmail,
        closeAuthModal,
    }), [authModalOpen, authModalStartMode, authModalBlocking, openAuthModal, openAuthModalForgotPassword, forgotPasswordPrefillEmail, closeAuthModal]);

    return (
      <AuthContext.Provider value={authValue}>
        <AuthModalContext.Provider value={modalValue}>
          {children}
        </AuthModalContext.Provider>
      </AuthContext.Provider>
    );
}
export function useAuth() {
    const ctx = useContext(AuthContext);
    if (!ctx)
        throw new Error("useAuth must be used within AuthProvider");
    return ctx;
}
export function useAuthModal() {
    const ctx = useContext(AuthModalContext);
    if (!ctx)
        throw new Error("useAuthModal must be used within AuthProvider");
    return ctx;
}
