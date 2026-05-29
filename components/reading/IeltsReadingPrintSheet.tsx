"use client";

import { ReadingBlockRenderer } from "@/components/reading/ReadingBlockRenderer";
import { splitReadingPassageParagraphs } from "@/lib/reading-passage-format";
import {
    READING_PART_COUNTS,
    READING_PART_STARTS,
} from "@/lib/reading-progress";
import type { ReadingContentMap } from "@/lib/reading-content";
import { IELTS_READING_PDF_CSS } from "@/lib/ielts-reading-pdf-styles";
import "@/components/ielts/ielts-exam-pdf.css";

type Props = {
    examLabel: string;
    testLabel: string;
    content: ReadingContentMap;
    answers: Record<number, string>;
    submitted: boolean;
    isCorrect: (qNum: number) => boolean | null;
    getCorrectAnswerText?: (qNum: number) => string | string[] | undefined;
    noParserRules?: boolean;
    partTitle: (part: 1 | 2 | 3) => string;
    questionsLabel: (part: 1 | 2 | 3, start: number, end: number) => string;
};

export function IeltsReadingPrintSheet({
    examLabel,
    testLabel,
    content,
    answers,
    submitted,
    isCorrect,
    getCorrectAnswerText,
    noParserRules,
    partTitle,
    questionsLabel,
}: Props) {
    const noop = () => {};

    return (
        <>
            <style
                data-ken-pdf-export-style
                dangerouslySetInnerHTML={{ __html: IELTS_READING_PDF_CSS }}
            />
            <div className="ielts-reading-print-sheet">
            {([1, 2, 3] as const).map((part) => {
                const passage = content.passages.find((p) => p.part === part);
                const blocks = content.parts[part].blocks;
                const partStart = READING_PART_STARTS[part - 1];
                const partEnd =
                    partStart + READING_PART_COUNTS[part - 1] - 1;
                const paragraphs = splitReadingPassageParagraphs(
                    passage?.content ?? "",
                );

                return (
                    <section
                        key={part}
                        className="ielts-reading-print-part"
                    >
                        {part === 1 ? (
                            <header className="ielts-reading-print-cover">
                                <p className="ielts-reading-print-cover-kicker">
                                    IELTS Academic Reading
                                </p>
                                <h1 className="ielts-reading-print-cover-title">
                                    {examLabel} — {testLabel}
                                </h1>
                                <p className="ielts-reading-print-cover-sub">
                                    Questions 1–40
                                </p>
                            </header>
                        ) : null}

                        <div className="ielts-reading-print-part-head">
                            <h2>{partTitle(part)}</h2>
                            <p>{questionsLabel(part, partStart, partEnd)}</p>
                            {passage?.title ? (
                                <p className="ielts-reading-print-passage-title">
                                    {passage.title}
                                </p>
                            ) : null}
                        </div>

                        <div className="ielts-reading-print-columns">
                            <div className="ielts-reading-print-passage">
                                <h3>Reading passage</h3>
                                <div className="ielts-reading-print-passage-body">
                                    {paragraphs.map((para, i) => (
                                        <p key={i}>{para}</p>
                                    ))}
                                </div>
                            </div>

                            <div className="ielts-reading-print-questions">
                                {blocks.map((block, i) => (
                                    <div
                                        key={i}
                                        className="ielts-reading-print-questions-segment"
                                    >
                                        {i === 0 ? <h3>Questions</h3> : null}
                                        <div className="ielts-reading-print-qblock">
                                        <ReadingBlockRenderer
                                            block={block}
                                            blockIndex={part * 100 + i}
                                            answers={answers}
                                            updateAnswer={noop}
                                            isCorrect={isCorrect}
                                            submitted={submitted}
                                            noParserRules={noParserRules}
                                            getCorrectAnswerText={
                                                getCorrectAnswerText
                                            }
                                            pdfMode
                                        />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </section>
                );
            })}
        </div>
        </>
    );
}
