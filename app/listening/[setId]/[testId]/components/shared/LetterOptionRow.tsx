"use client";

import type { ReactNode } from "react";
import { LetterOptionCircle } from "./LetterOptionCircle";

type Props = {
    htmlFor: string;
    letter: string;
    selected: boolean;
    disabled: boolean;
    isWrong: boolean;
    isCorrect: boolean;
    children: ReactNode;
    inputType: "radio" | "checkbox";
    inputName?: string;
    inputValue: string;
    checked: boolean;
    onChange: () => void;
};

/** Một dòng option: vòng chữ A/B/C thẳng hàng với nội dung (1 hoặc nhiều dòng). */
export function LetterOptionRow({
    htmlFor,
    letter,
    selected,
    disabled,
    isWrong,
    isCorrect,
    children,
    inputType,
    inputName,
    inputValue,
    checked,
    onChange,
}: Props) {
    return (
        <label
            htmlFor={htmlFor}
            className={`grid grid-cols-[1.25rem_minmax(0,1fr)] items-start gap-x-2 rounded-md py-1 -mx-1 px-1 transition-colors ${
                disabled
                    ? "cursor-default"
                    : "cursor-pointer hover:bg-zinc-100/80 dark:hover:bg-zinc-800/50"
            }`}
        >
            <input
                type={inputType}
                id={htmlFor}
                name={inputName}
                value={inputValue}
                checked={checked}
                onChange={onChange}
                disabled={disabled}
                className="sr-only"
            />
            <span className="flex h-5 items-center justify-center self-start">
                <LetterOptionCircle
                    letter={letter}
                    selected={selected}
                    disabled={disabled}
                    isWrong={isWrong}
                    isCorrect={isCorrect}
                />
            </span>
            <span className="min-w-0 pt-px text-base leading-normal">{children}</span>
        </label>
    );
}
