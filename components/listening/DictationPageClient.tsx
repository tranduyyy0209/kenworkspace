"use client";

import { useMemo, useState } from "react";
import { BookOpen } from "lucide-react";
import { DictationPlayer } from "@/components/listening/DictationPlayer";
import { ShadowingPlayer } from "@/components/listening/ShadowingPlayer";

const BOOKS = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
const TESTS = [1, 2, 3, 4];
const PARTS = [1, 2, 3, 4];

/**
 * The list of parts that have sentence timings comes from the server page, so
 * the browser no longer downloads every test's timeline (~0.9 MB) to build
 * the menus.
 */
export function DictationPageClient({ available }: { available: string[] }) {
    const availableSet = useMemo(() => new Set(available), [available]);
    const [book, setBook] = useState(20);
    const [test, setTest] = useState(1);
    const [part, setPart] = useState(1);
    const [mode, setMode] = useState<"dictation" | "shadowing">("dictation");

    const setId = `cambridge-${book}`;
    const testId = `test-${test}`;

    const availableTests = useMemo(
        () => TESTS.filter((t) => PARTS.some((p) => availableSet.has(`cambridge-${book}:test-${t}|${p}`))),
        [book, availableSet],
    );

    const availableParts = useMemo(
        () => PARTS.filter((p) => availableSet.has(`cambridge-${book}:test-${test}|${p}`)),
        [book, test, availableSet],
    );

    // Auto-fix if current selection becomes invalid
    const effectiveTest = availableTests.includes(test) ? test : (availableTests[0] ?? 1);
    const effectivePart = availableParts.includes(part) ? part : (availableParts[0] ?? 1);

    const selectClass =
        "h-10 rounded-xl border border-zinc-300 bg-white px-3 text-sm text-zinc-900 outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-200 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-blue-400 dark:focus:ring-blue-900/30";

    return (
        <div className="mx-auto max-w-5xl space-y-6 py-8">
            {/* Header */}
            <div className="space-y-1">
                <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                    <BookOpen className="h-6 w-6 text-blue-600 dark:text-blue-400" aria-hidden />
                    Dictation Practice
                </h1>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                    Listen to each sentence and type what you hear. Numbers, phone numbers, and postcodes accepted.
                </p>
            </div>

            {/* Selector */}
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                <div className="flex flex-col gap-1">
                    <label className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Book</label>
                    <select
                        value={book}
                        onChange={(e) => setBook(Number(e.target.value))}
                        className={selectClass}
                    >
                        {BOOKS.map((b) => (
                            <option key={b} value={b}>
                                Cambridge {b}
                            </option>
                        ))}
                    </select>
                </div>
                <div className="flex flex-col gap-1">
                    <label className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Test</label>
                    <select
                        value={effectiveTest}
                        onChange={(e) => setTest(Number(e.target.value))}
                        className={selectClass}
                    >
                        {availableTests.map((t) => (
                            <option key={t} value={t}>
                                Test {t}
                            </option>
                        ))}
                    </select>
                </div>
                <div className="flex flex-col gap-1">
                    <label className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Part</label>
                    <select
                        value={effectivePart}
                        onChange={(e) => setPart(Number(e.target.value))}
                        className={selectClass}
                    >
                        {availableParts.map((p) => (
                            <option key={p} value={p}>
                                Part {p}
                            </option>
                        ))}
                    </select>
                </div>
            </div>

            <div className="flex gap-1 rounded-xl bg-zinc-100 p-1 text-sm dark:bg-zinc-800">
                {(["dictation", "shadowing"] as const).map((m) => (
                    <button
                        key={m}
                        type="button"
                        onClick={() => setMode(m)}
                        className={`flex-1 rounded-lg px-3 py-1.5 font-semibold transition ${
                            mode === m
                                ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-50"
                                : "text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                        }`}
                    >
                        {m === "dictation" ? "Dictation (gõ lại)" : "Shadowing (nói theo)"}
                    </button>
                ))}
            </div>

            {/* Player */}
            {mode === "dictation" ? (
                <DictationPlayer
                    key={`${setId}-${testId}-${effectivePart}`}
                    setId={setId}
                    testId={testId}
                    part={effectivePart}
                />
            ) : (
                <ShadowingPlayer
                    key={`shadow-${setId}-${testId}-${effectivePart}`}
                    setId={setId}
                    testId={testId}
                    part={effectivePart}
                />
            )}
        </div>
    );
}
