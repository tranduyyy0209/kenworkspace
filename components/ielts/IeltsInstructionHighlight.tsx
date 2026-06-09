"use client";

import { renderInstructionHighlights } from "@/lib/ielts-instruction-highlight";

/** Bold emphasis for Cambridge instruction keywords (all question types). */
export function IeltsInstructionHighlight({ text }: { text: string }) {
    return <>{renderInstructionHighlights(text)}</>;
}
