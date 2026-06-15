import type {
    ReadingContentMap,
    ReadingQuestionBlock,
    ReadingSentenceCompletionBlock,
} from "@/lib/reading-content";
import type { NotesNode, NotesSection } from "@/lib/listening-notes-schema";
import { parseBracketAndEllipsisParts } from "@/lib/reading-notes-parse";

function upgradeNotesNode(node: NotesNode): NotesNode {
    if (!("parts" in node)) return node;
    const needsBracket = node.parts.some(
        (p) => p.type === "text" && /\[(\d{1,2})\]/.test(p.text),
    );
    if (!needsBracket) return node;
    const merged = node.parts.flatMap((p) => {
        if (p.type === "text" && /\[(\d{1,2})\]/.test(p.text)) {
            return parseBracketAndEllipsisParts(p.text);
        }
        return [p];
    });
    return { ...node, parts: merged };
}

function upgradeNotesSections(
    sections: NotesSection[] | undefined,
): NotesSection[] | undefined {
    if (!sections?.length) return sections;
    return sections.map((s) => ({
        ...s,
        nodes: s.nodes.map(upgradeNotesNode),
    }));
}

function stripInvalidQNums(block: ReadingQuestionBlock): ReadingQuestionBlock {
    switch (block.type) {
        case "trueFalseNg":
            return {
                ...block,
                questions: block.questions.filter((q) => q.qNum >= 1 && q.qNum <= 40),
            };
        case "paragraphMatch":
        case "matchPerson":
            return {
                ...block,
                items: block.items.filter((i) => i.qNum >= 1 && i.qNum <= 40),
            };
        case "sentenceCompletion":
            return {
                ...block,
                items: block.items.filter((i) => i.qNum >= 1 && i.qNum <= 40),
            };
        case "multipleChoice":
            return {
                ...block,
                questions: block.questions.filter((q) => q.qNum >= 1 && q.qNum <= 40),
            };
        case "notes":
            return {
                ...block,
                sections: upgradeNotesSections(block.sections),
                items: block.items?.filter((i) => i.qNum >= 1 && i.qNum <= 40),
            };
        case "summary":
            return {
                ...block,
                sections: upgradeNotesSections(block.sections),
                items: block.items?.filter((i) => i.qNum >= 1 && i.qNum <= 40),
            };
        case "summaryFromList":
            return {
                ...block,
                items: (block.items ?? []).filter((i) => i.qNum >= 1 && i.qNum <= 40),
            };
        default:
            return block;
    }
}

const TFNG_PATCHES: Record<string, Array<{ qNum: number; text: string }>> = {
    "cambridge-17|test-3": [
        {
            qNum: 6,
            text: "Significant numbers of thylacines were killed by humans from the 1830s onwards.",
        },
        {
            qNum: 7,
            text: "Several thylacines were born in zoos during the late 1800s.",
        },
        {
            qNum: 8,
            text: "John Gould's prediction about the thylacine surprised some biologists.",
        },
        {
            qNum: 9,
            text: "In the early 1900s, many scientists became worried about the possible extinction of the thylacine.",
        },
        {
            qNum: 10,
            text: "T.T. Flynn's proposal to rehome captive thylacines on an island proved to be impractical.",
        },
        {
            qNum: 11,
            text: "There were still reasonable numbers of thylacines in existence when a piece of legislation protecting the species during their breeding season was passed.",
        },
        {
            qNum: 12,
            text: "From 1930 to 1936, the only known living thylacines were all in captivity.",
        },
        {
            qNum: 13,
            text: "Attempts to find living thylacines are now rarely made.",
        },
    ],
};

const YNG_PATCHES: Record<string, Array<{ qNum: number; text: string }>> = {
    "cambridge-17|test-3": [
        {
            qNum: 32,
            text: "The description in the first chapter of how New York probably looked from the air in the early 1600s lacks interest.",
        },
        {
            qNum: 33,
            text: "Chapters two and three prepare the reader well for material yet to come.",
        },
        {
            qNum: 34,
            text: "The biggest problem for many nineteenth-century New York immigrant neighbourhoods was a lack of amenities.",
        },
        {
            qNum: 35,
            text: "In the nineteenth century, New York's immigrant neighbourhoods tended to concentrate around the harbour.",
        },
    ],
};

const DIAGRAM_PATCHES: Record<
    string,
    {
        instruction: string;
        instructionSub: string;
        items: ReadingSentenceCompletionBlock["items"];
    }
> = {
    "cambridge-11|test-1|2": {
        instruction: "Label the diagram below.",
        instructionSub:
            "Choose ONE WORD from the passage for each answer.\nWrite your answers in boxes 20-26 on your answer sheet.",
        items: [
            {
                qNum: 20,
                textBefore: "A pair of ",
                textAfter: " are lifted in order to shut out water from canal basin.",
            },
            {
                qNum: 21,
                textBefore: "A ",
                textAfter: " is taken out, enabling Wheel to rotate.",
            },
            { qNum: 22, textBefore: "Hydraulic motors drive ", textAfter: "." },
            {
                qNum: 23,
                textBefore: "A range of different-sized ",
                textAfter: " ensures boat keeps upright.",
            },
            {
                qNum: 24,
                textBefore: "Boat reaches top Wheel, then moves directly onto ",
                textAfter: ".",
            },
            {
                qNum: 25,
                textBefore: "Boat travels through tunnel beneath Roman ",
                textAfter: ".",
            },
            { qNum: 26, textBefore: "", textAfter: " raise boat 11m to level of Union Canal." },
        ],
    },
};

const FULL_PART_BLOCKS: Partial<
    Record<string, Partial<Record<1 | 2 | 3, ReadingQuestionBlock[]>>>
> = {
    "cambridge-17|test-3": {
        2: [
            {
                type: "paragraphMatch",
                instruction:
                    "Reading Passage 2 has eight paragraphs, A–H.\n\nWhich paragraph contains the following information?\n\nWrite the correct letter, A–H, in boxes 14–20 on your answer sheet.",
                letters: ["A", "B", "C", "D", "E", "F", "G", "H"],
                items: [
                    {
                        qNum: 14,
                        text: "examples of a range of potential environmental advantages of oil palm tree cultivation",
                    },
                    {
                        qNum: 15,
                        text: "description of an organisation which controls the environmental impact of palm oil production",
                    },
                    {
                        qNum: 16,
                        text: "examples of the widespread global use of palm oil",
                    },
                    {
                        qNum: 17,
                        text: "reference to a particular species which could benefit the ecosystem of oil palm plantations",
                    },
                    {
                        qNum: 18,
                        text: "figures illustrating the rapid expansion of the palm oil industry",
                    },
                    {
                        qNum: 19,
                        text: "an economic justification for not opposing the palm oil industry",
                    },
                    {
                        qNum: 20,
                        text: "examples of creatures badly affected by the establishment of oil palm plantations",
                    },
                ],
            },
            {
                type: "chooseTwo",
                instruction: "Choose TWO letters, A–E.",
                question:
                    "Which TWO statements are made about the Roundtable on Sustainable Palm Oil (RSPO)?",
                options: [
                    {
                        letter: "A",
                        text: "Its membership has grown steadily over the course of the last decade.",
                    },
                    {
                        letter: "B",
                        text: "It demands that certified producers be open and honest about their practices.",
                    },
                    {
                        letter: "C",
                        text: "It took several years to establish its set of criteria for sustainable palm oil certification.",
                    },
                    {
                        letter: "D",
                        text: "Its regulations regarding sustainability are stricter than those governing other industries.",
                    },
                    {
                        letter: "E",
                        text: "It was formed at the request of environmentalists concerned about the loss of virgin forests.",
                    },
                ],
                qNums: [21, 22],
            },
            {
                type: "sentenceCompletion",
                instruction: "Complete the sentences below.",
                instructionSub:
                    "Choose NO MORE THAN TWO WORDS from the passage for each answer.\nWrite your answers in boxes 23–26 on your answer sheet.",
                items: [
                    {
                        qNum: 23,
                        textBefore:
                            "One advantage of palm oil for manufacturers is that it stays ",
                        textAfter: " even when not refrigerated.",
                    },
                    {
                        qNum: 24,
                        textBefore: "The ",
                        textAfter:
                            " is the best known of the animals suffering habitat loss as a result of the spread of oil palm plantations.",
                    },
                    {
                        qNum: 25,
                        textBefore:
                            "As one of its criteria for the certification of sustainable palm oil, the RSPO insists that growers check ",
                        textAfter: " on a routine basis.",
                    },
                    {
                        qNum: 26,
                        textBefore:
                            "Ellwood and his researchers are looking into whether the bird's nest fern could restore ",
                        textAfter: " in areas where oil palm trees are grown.",
                    },
                ],
            },
        ],
        3: [
            {
                type: "multipleChoice",
                instruction:
                    "Choose the correct letter, A, B, C or D.\n\nWrite the correct letter in boxes 27–31 on your answer sheet.",
                questions: [
                    {
                        qNum: 27,
                        text: "What point does Shester make about Barr's book in the first paragraph?",
                        options: [
                            {
                                letter: "A",
                                text: "It gives a highly original explanation for urban development.",
                            },
                            {
                                letter: "B",
                                text: "Elements of Barr's research papers are incorporated throughout the book.",
                            },
                            {
                                letter: "C",
                                text: "Other books that are available on the subject have taken a different approach.",
                            },
                            {
                                letter: "D",
                                text: "It covers a range of factors that affected the development of New York.",
                            },
                        ],
                    },
                    {
                        qNum: 28,
                        text: "How does Shester respond to the information in the book about tenements?",
                        options: [
                            {
                                letter: "A",
                                text: "She describes the reasons for Barr's interest.",
                            },
                            {
                                letter: "B",
                                text: "She indicates a potential problem with Barr's analysis.",
                            },
                            {
                                letter: "C",
                                text: "She compares Barr's conclusion with that of other writers.",
                            },
                            {
                                letter: "D",
                                text: "She provides details about the sources Barr used for his research.",
                            },
                        ],
                    },
                    {
                        qNum: 29,
                        text: "What does Shester say about chapter six of the book?",
                        options: [
                            { letter: "A", text: "It contains conflicting data." },
                            {
                                letter: "B",
                                text: "It focuses too much on possible trends.",
                            },
                            {
                                letter: "C",
                                text: "It is too specialised for most readers.",
                            },
                            {
                                letter: "D",
                                text: "It draws on research that is out of date.",
                            },
                        ],
                    },
                    {
                        qNum: 30,
                        text: "What does Shester suggest about the chapters focusing on the 1920s building boom?",
                        options: [
                            {
                                letter: "A",
                                text: "The information should have been organised differently.",
                            },
                            {
                                letter: "B",
                                text: "More facts are needed about the way construction was financed.",
                            },
                            {
                                letter: "C",
                                text: "The explanation that is given for the building boom is unlikely.",
                            },
                            {
                                letter: "D",
                                text: "Some parts will have limited appeal to certain people.",
                            },
                        ],
                    },
                    {
                        qNum: 31,
                        text: "What impresses Shester the most about the chapter on land values?",
                        options: [
                            {
                                letter: "A",
                                text: "the broad time period that is covered",
                            },
                            {
                                letter: "B",
                                text: "the interesting questions that Barr asks",
                            },
                            {
                                letter: "C",
                                text: "the nature of the research into the topic",
                            },
                            {
                                letter: "D",
                                text: "the recommendations Barr makes for the future",
                            },
                        ],
                    },
                ],
            },
            {
                type: "trueFalseNg",
                variant: "yesNoNg",
                instruction:
                    "Do the following statements agree with the claims of the writer in Reading Passage 3?\n\nWrite YES if the statement agrees with the claims of the writer, NO if the statement contradicts the claims of the writer, NOT GIVEN if it is impossible to say what the writer thinks about this.",
                questions: YNG_PATCHES["cambridge-17|test-3"],
            },
            {
                type: "summaryFromList",
                instruction:
                    "Complete the summary using the list of words or phrases, A–J, below.",
                title: "The bedrock myth",
                options: [
                    { letter: "A", text: "development plans" },
                    { letter: "B", text: "deep excavations" },
                    { letter: "C", text: "great distance" },
                    { letter: "D", text: "excessive expense" },
                    { letter: "E", text: "impossible tasks" },
                    { letter: "F", text: "associated risks" },
                    { letter: "G", text: "water level" },
                    { letter: "H", text: "specific areas" },
                    { letter: "I", text: "total expenditure" },
                    { letter: "J", text: "construction guidelines" },
                ],
                items: [
                    {
                        qNum: 36,
                        prefix:
                            "In chapter seven, Barr indicates how the lack of bedrock close to the surface does not explain why skyscrapers are absent from ",
                        suffix: ".",
                    },
                    {
                        qNum: 37,
                        prefix:
                            "He points out that although the cost of foundations increases when bedrock is deep below the surface, this cannot be regarded as ",
                        suffix: ",",
                    },
                    {
                        qNum: 38,
                        prefix: "especially when compared to ",
                        suffix: ".",
                    },
                    {
                        qNum: 39,
                        prefix:
                            "A particularly enjoyable part of the chapter was Barr's account of how foundations are built. He describes not only how ",
                        suffix: " are made possible by the use of caissons,",
                    },
                    {
                        qNum: 40,
                        prefix: "but he also discusses their ",
                        suffix: ".",
                    },
                ],
            },
        ],
    },
};

function applyTfngPatch(
    blocks: ReadingQuestionBlock[],
    patch: Array<{ qNum: number; text: string }>,
): ReadingQuestionBlock[] {
    const patchedNums = new Set(patch.map((q) => q.qNum));
    const hasExisting = blocks.some(
        (b) =>
            b.type === "trueFalseNg" &&
            b.questions.some((q) => patchedNums.has(q.qNum)),
    );
    if (hasExisting) {
        return blocks.map((block) => {
            if (block.type !== "trueFalseNg") return block;
            const questions = block.questions.map((q) => {
                const replacement = patch.find((p) => p.qNum === q.qNum);
                if (
                    replacement &&
                    q.text.trim().toUpperCase() === "NOT GIVEN"
                ) {
                    return { ...q, text: replacement.text };
                }
                return q;
            });
            return { ...block, questions };
        });
    }

    const tfngBlock: ReadingQuestionBlock = {
        type: "trueFalseNg",
        instruction:
            "Do the following statements agree with the information given in Reading Passage 1?\n\nIn boxes 6–13 on your answer sheet, write\n\nTRUE if the statement agrees with the information\nFALSE if the statement contradicts the information\nNOT GIVEN if there is no information on this",
        questions: patch,
    };

    const notesIdx = blocks.findIndex((b) => b.type === "notes");
    if (notesIdx >= 0) {
        const out = [...blocks];
        out.splice(notesIdx + 1, 0, tfngBlock);
        return out;
    }
    return [...blocks, tfngBlock];
}

function applyDiagramPatch(
    blocks: ReadingQuestionBlock[],
    patch: (typeof DIAGRAM_PATCHES)[string],
): ReadingQuestionBlock[] {
    return blocks.map((block) => {
        if (
            block.type !== "sentenceCompletion" ||
            !/label the diagram/i.test(block.instruction) ||
            (block.items && block.items.length > 0)
        ) {
            return block;
        }
        return {
            ...block,
            instruction: patch.instruction,
            instructionSub: patch.instructionSub,
            items: patch.items,
        };
    });
}

function removeMashedTfngNotes(blocks: ReadingQuestionBlock[]): ReadingQuestionBlock[] {
    return blocks.filter(
        (b) =>
            !(
                b.type === "trueFalseNg" &&
                /complete the (?:notes|table) below/i.test(b.instruction)
            ),
    );
}

function mergeNotesBlocks(blocks: ReadingQuestionBlock[]): ReadingQuestionBlock[] {
    const notes = blocks.filter((b) => b.type === "notes");
    const rest = blocks.filter((b) => b.type !== "notes");
    if (notes.length <= 1) return blocks;
    return [...notes.slice(0, 1), ...rest];
}

export function repairReadingContent(
    content: ReadingContentMap,
    setId: string,
    testId: string,
): ReadingContentMap {
    const key = `${setId}|${testId}`;
    const parts = { ...content.parts };
    const fullPartPatch = FULL_PART_BLOCKS[key];

    for (const part of [1, 2, 3] as const) {
        if (fullPartPatch?.[part]) {
            let blocks = fullPartPatch[part]!;
            if (part === 1) {
                const notesBlock = parts[part].blocks.find((b) => b.type === "notes");
                blocks = notesBlock ? [notesBlock, ...blocks] : blocks;
            }
            parts[part] = { blocks };
            continue;
        }

        let blocks = parts[part].blocks
            .map(stripInvalidQNums)
            .filter((b) => {
                if (b.type === "matchPerson" || b.type === "paragraphMatch") {
                    return b.items.length > 0;
                }
                if (b.type === "trueFalseNg") {
                    return b.questions.length > 0;
                }
                return true;
            });

        blocks = removeMashedTfngNotes(blocks);
        blocks = mergeNotesBlocks(blocks);

        if (part === 1 && TFNG_PATCHES[key]) {
            blocks = applyTfngPatch(blocks, TFNG_PATCHES[key]);
        }

        const diagramKey = `${key}|${part}`;
        if (DIAGRAM_PATCHES[diagramKey]) {
            blocks = applyDiagramPatch(blocks, DIAGRAM_PATCHES[diagramKey]);
        }

        parts[part] = { blocks };
    }

    return { ...content, parts };
}
