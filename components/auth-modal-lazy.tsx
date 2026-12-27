"use client";
import dynamic from "next/dynamic";
import { useAuthModal } from "@/lib/auth-context";
const AuthModal = dynamic(() => import("@/components/auth-modal").then((m) => ({ default: m.AuthModal })), { ssr: false });
/** Loaded when it is opened: it was downloaded on every page. */
export function AuthModalLazy() {
    const { authModalOpen } = useAuthModal();
    return authModalOpen ? <AuthModal /> : null;
}
