"use client";
import { memo } from "react";
import { useI18n } from "@/components/i18n-provider";
import { Tooltip } from "@/components/ui/Tooltip";
import {
    qBadgeBorderCorrectClass,
    qBadgeBorderNeutralClass,
    qBadgeBorderWrongClass,
    qBadgeOutlineCorrectClass,
    qBadgeOutlineNeutralClass,
    qBadgeOutlineWrongClass,
    qBadgeSolidCorrectClass,
    qBadgeSolidNeutralClass,
    qBadgeSolidWrongClass,
} from "@/components/ielts";
import { useScrollToAnswer } from "../ScrollToAnswerContext";
type Props = {
    qNum: number;
    correct: boolean | null;
    variant?: "badge" | "outline" | "border" | "pdf";
    label?: string;
};
function QBadgeInner({ qNum, correct, variant = "badge", label }: Props) {
    const display = label ?? String(qNum);
    const { t } = useI18n();
    const scrollToAnswer = useScrollToAnswer();
    const scrollTitle = scrollToAnswer ? t("scrollToQuestionInTranscriptTooltip").replace("{n}", String(qNum)) : undefined;
    const handleClick = () => {
        scrollToAnswer?.(qNum);
    };
    const clickableClass = scrollToAnswer ? "cursor-pointer hover:opacity-90" : "";
    if (variant === "border") {
        const color = correct === true
            ? qBadgeBorderCorrectClass
            : correct === false
                ? qBadgeBorderWrongClass
                : qBadgeBorderNeutralClass;
        const El = scrollToAnswer ? "button" : "span";
        const el = (<El type={scrollToAnswer ? "button" : undefined} onClick={scrollToAnswer ? handleClick : undefined} className={`flex h-8 min-w-8 shrink-0 items-center justify-center rounded-md border px-1 text-sm font-bold transition-colors ${color} ${clickableClass}`}>
        {display}
      </El>);
        return scrollTitle ? <Tooltip content={scrollTitle}>{el}</Tooltip> : el;
    }
    if (variant === "outline") {
        const color = correct === true
            ? qBadgeOutlineCorrectClass
            : correct === false
                ? qBadgeOutlineWrongClass
                : qBadgeOutlineNeutralClass;
        const El = scrollToAnswer ? "button" : "span";
        const el = (<El type={scrollToAnswer ? "button" : undefined} onClick={scrollToAnswer ? handleClick : undefined} className={`inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-md border px-1 align-middle text-xs font-semibold transition-colors ${color} ${clickableClass}`}>
        {display}
      </El>);
        return scrollTitle ? <Tooltip content={scrollTitle}>{el}</Tooltip> : el;
    }
    if (variant === "pdf") {
        return (
            <span className="ielts-q-badge" aria-label={`Question ${qNum}`}>
                {display}
            </span>
        );
    }
    const color = correct === true
        ? qBadgeSolidCorrectClass
        : correct === false
            ? qBadgeSolidWrongClass
            : qBadgeSolidNeutralClass;
    const btn = (<button type="button" onClick={scrollToAnswer ? handleClick : undefined} className={`flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md px-1 text-xs font-semibold transition-colors ${color} ${clickableClass}`}>
      {display}
    </button>);
    return scrollTitle ? <Tooltip content={scrollTitle}>{btn}</Tooltip> : btn;
}
export const QBadge = memo(QBadgeInner);
