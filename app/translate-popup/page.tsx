"use client";

import { Suspense } from "react";
import { TranslatePopupPanel } from "@/components/lookup/translate-popup-panel";

export default function TranslatePopupPage() {
    return (
        <Suspense>
            <TranslatePopupPanel />
        </Suspense>
    );
}
