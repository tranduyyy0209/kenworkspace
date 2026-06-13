import { engnovateWritingContent } from "./engnovate-writing-generated/content";
import { WRITING_TASK1_GUIDE_DEMO } from "./writing-task1-guide";

const GUIDE_DEMO_TASK1 = {
    prompt:
        "The table shows the number of universities ranked in the top 200 in the world (2011) in three subjects in five countries. Summarise the information by selecting and reporting the main features, and make comparisons where relevant.",
    imageUrl: null as string | null,
};
export type WritingTaskContent = {
    task1: {
        prompt: string;
        imageUrl: string | null;
    };
    task2: {
        prompt: string;
    };
};
export function hasWritingContent(setId: string, testId: string): boolean {
    const key = `${setId}|${testId}`;
    return key in engnovateWritingContent;
}
export function getWritingContent(setId: string, testId: string): WritingTaskContent | null {
    const key = `${setId}|${testId}`;
    if (
        setId === WRITING_TASK1_GUIDE_DEMO.setId &&
        testId === WRITING_TASK1_GUIDE_DEMO.testId
    ) {
        const raw =
            engnovateWritingContent[key as keyof typeof engnovateWritingContent];
        if (!raw) return null;
        return {
            ...raw,
            task1: GUIDE_DEMO_TASK1,
        };
    }
    const raw = engnovateWritingContent[key as keyof typeof engnovateWritingContent];
    if (!raw)
        return null;
    return raw;
}
