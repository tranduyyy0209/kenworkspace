"use client";

import { useCallback, useEffect, useState } from "react";
import { SignupPopupModal } from "@/components/dolphin/signup-popup-modal";
import { PREPLY_SIGNUP_OPEN_EVENT } from "@/lib/preply-signup-open";

export function PreplySignupPopupLauncher() {
  const [open, setOpen] = useState(false);
  const openPopup = useCallback(() => setOpen(true), []);
  const closePopup = useCallback(() => setOpen(false), []);

  useEffect(() => {
    const onOpen = () => openPopup();
    window.addEventListener(PREPLY_SIGNUP_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(PREPLY_SIGNUP_OPEN_EVENT, onOpen);
  }, [openPopup]);

  if (!open) return null;

  return <SignupPopupModal open={open} onClose={closePopup} />;
}
