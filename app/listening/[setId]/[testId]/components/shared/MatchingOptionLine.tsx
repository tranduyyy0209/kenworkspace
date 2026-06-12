"use client";

import { HighlightableSegment } from "../HighlightContext";

type Props = {
    letter: string;
    text: string;
    segmentId: string;
};

/** Một dòng trong box A–G — chữ cái thẳng cột với nội dung. */
export function MatchingOptionLine({ letter, text, segmentId }: Props) {
    return (
        <li className="grid grid-cols-[1.25rem_minmax(0,1fr)] items-start gap-x-2 text-base leading-normal">
            <span className="flex h-5 items-center justify-center text-base font-semibold text-zinc-800 dark:text-zinc-200">
                {letter}
            </span>
            <span className="min-w-0 pt-px text-zinc-700 dark:text-zinc-300">
                <HighlightableSegment id={segmentId}>{text}</HighlightableSegment>
            </span>
        </li>
    );
}
