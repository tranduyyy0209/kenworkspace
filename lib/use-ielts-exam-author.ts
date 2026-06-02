"use client";

import { useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { getOrCreateIeltsGuestUsername } from "@/lib/ielts-guest-identity";

export function useIeltsExamAuthor() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const viewAuthor = searchParams.get("author")?.trim().toLowerCase() || null;

  const ownUsername = useMemo(
    () => user?.username ?? getOrCreateIeltsGuestUsername(),
    [user?.username],
  );

  const isViewingOther = Boolean(viewAuthor && viewAuthor !== ownUsername);
  const authorUsername = isViewingOther ? viewAuthor! : ownUsername;
  const canEdit = !isViewingOther;

  return {
    user,
    ownUsername,
    viewAuthor,
    authorUsername,
    isViewingOther,
    canEdit,
  };
}
