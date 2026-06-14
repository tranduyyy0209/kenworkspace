"use client";

import { useCallback, useEffect, useState } from "react";
import { Mail } from "lucide-react";
import { usePathname } from "next/navigation";
import { MailLoginPopupModal } from "@/components/dolphin/mail-login-popup-modal";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";
import { userHasPreplyFeatureAccess } from "@/lib/preply-feature-access";
import { MAIL_LOGIN_OPEN_EVENT } from "@/lib/mail-login-open";

function isPreplyToolPath(path: string): boolean {
  return (
    path === "/dolphin" ||
    path.startsWith("/dolphin/") ||
    path === "/preply-chats" ||
    path.startsWith("/preply-chats/") ||
    path === "/preply-login" ||
    path.startsWith("/preply-login/")
  );
}

export function MailLoginFloatingLauncher() {
  const pathname = usePathname() ?? "";
  const { t } = useI18n();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  const allowed =
    Boolean(user) && userHasPreplyFeatureAccess(user?.username);
  const onMailLoginPage =
    pathname === "/dolphin/mail-login" ||
    pathname.startsWith("/dolphin/mail-login/");
  const showFab = allowed && isPreplyToolPath(pathname) && !onMailLoginPage;

  const openPopup = useCallback(() => setOpen(true), []);
  const closePopup = useCallback(() => setOpen(false), []);

  useEffect(() => {
    const onOpen = () => openPopup();
    window.addEventListener(MAIL_LOGIN_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(MAIL_LOGIN_OPEN_EVENT, onOpen);
  }, [openPopup]);

  if (!showFab && !open) return null;

  return (
    <>
      {showFab ? (
        <button
          type="button"
          onClick={openPopup}
          title={t("mailLoginFloatingOpen")}
          aria-label={t("mailLoginFloatingOpen")}
          className="fixed right-[max(1rem,env(safe-area-inset-right,0px))] top-[42%] z-[45] inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-zinc-200/90 bg-white/95 text-sky-700 shadow-lg ring-1 ring-black/[0.04] backdrop-blur-sm transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-800 dark:border-zinc-600 dark:bg-zinc-900/95 dark:text-sky-300 dark:ring-white/[0.06] dark:hover:border-sky-500/50 dark:hover:bg-sky-950/50"
        >
          <Mail className="h-5 w-5" aria-hidden />
        </button>
      ) : null}
      <MailLoginPopupModal open={open} onClose={closePopup} />
    </>
  );
}
