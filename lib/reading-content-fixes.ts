/**
 * Corrections to Cambridge Reading question data that the generated sources
 * (engnovate-reading-generated, reading-data) get wrong: question groups that
 * were dropped, lists of options that were lost, diagrams that are only a
 * picture in the book.
 *
 * Each entry is a complete question group. repairReadingContent
 * (lib/reading-content-repair.ts) puts it in place of every block of the same
 * part that asks any of its questions, or inserts it in question order when
 * none does. Change exam content here, not in the renderers.
 *
 * Source: the engnovate.com test pages, checked question by question.
 */
import type {
    ReadingMatchPersonBlock,
    ReadingMultipleChoiceBlock,
    ReadingQuestionBlock,
    ReadingSentenceCompletionBlock,
    ReadingSummaryFromListBlock,
    ReadingTrueFalseNgBlock,
} from "./reading-content";
import type { InlinePart, NotesSection } from "./listening-notes-schema";

type Part = 1 | 2 | 3;
export type ReadingBlockFixes = Partial<Record<Part, ReadingQuestionBlock[]>>;

// ─── builders (keep the data below short and readable) ───────────────────────

const TFNG_INSTRUCTION =
    "Do the following statements agree with the information given in Reading Passage {p}?\n\nIn boxes {r} on your answer sheet, write\n\nTRUE if the statement agrees with the information\nFALSE if the statement contradicts the information\nNOT GIVEN if there is no information on this";

function boxes(from: number, to: number): string {
    return `${from}-${to}`;
}

function tfng(passage: Part, questions: Array<[number, string]>): ReadingTrueFalseNgBlock {
    const nums = questions.map(([n]) => n);
    return {
        type: "trueFalseNg",
        instruction: TFNG_INSTRUCTION.replace("{p}", String(passage)).replace(
            "{r}",
            boxes(Math.min(...nums), Math.max(...nums)),
        ),
        questions: questions.map(([qNum, text]) => ({ qNum, text })),
    };
}

const YNG_INSTRUCTION =
    "Do the following statements agree with the claims of the writer in Reading Passage {p}?\n\nIn boxes {r} on your answer sheet, write\n\nYES if the statement agrees with the claims of the writer\nNO if the statement contradicts the claims of the writer\nNOT GIVEN if it is impossible to say what the writer thinks about this";

function yesNoNg(passage: Part, questions: Array<[number, string]>): ReadingTrueFalseNgBlock {
    const nums = questions.map(([n]) => n);
    return {
        type: "trueFalseNg",
        variant: "yesNoNg",
        instruction: YNG_INSTRUCTION.replace("{p}", String(passage)).replace(
            "{r}",
            boxes(Math.min(...nums), Math.max(...nums)),
        ),
        questions: questions.map(([qNum, text]) => ({ qNum, text })),
    };
}

function matchList(
    instruction: string,
    listLabel: string,
    options: Array<[string, string]>,
    items: Array<[number, string]>,
): ReadingMatchPersonBlock {
    return {
        type: "matchPerson",
        instruction,
        listLabel,
        people: options.map(([letter, name]) => ({ letter, name })),
        items: items.map(([qNum, text]) => ({ qNum, text })),
    };
}

function multipleChoice(
    from: number,
    to: number,
    questions: Array<[number, string, [string, string, string, string]]>,
): ReadingMultipleChoiceBlock {
    return {
        type: "multipleChoice",
        instruction: `Choose the correct letter, A, B, C or D.\n\nWrite the correct letter in boxes ${boxes(from, to)} on your answer sheet.`,
        questions: questions.map(([qNum, text, opts]) => ({
            qNum,
            text,
            options: opts.map((t, i) => ({ letter: "ABCD"[i]!, text: t })),
        })),
    };
}

/** "Label the diagram": the picture plus each numbered label as text. */
function diagram(
    from: number,
    to: number,
    wordLimit: string,
    images: ReadingSentenceCompletionBlock["images"],
    labels: Array<[number, string, string]>,
): ReadingSentenceCompletionBlock {
    return {
        type: "sentenceCompletion",
        instruction: (images?.length ?? 0) > 1 ? "Label the diagrams below." : "Label the diagram below.",
        instructionSub: `${wordLimit}\nWrite your answers in boxes ${boxes(from, to)} on your answer sheet.`,
        images,
        items: labels.map(([qNum, textBefore, textAfter]) => ({ qNum, textBefore, textAfter })),
    };
}

/** Text with `{n}` marking the blank for question n. */
function line(src: string): InlinePart[] {
    const parts: InlinePart[] = [];
    for (const piece of src.split(/(\{\d+\})/)) {
        const m = /^\{(\d+)\}$/.exec(piece);
        if (m) parts.push({ type: "blank", qNum: Number(m[1]) });
        else if (piece) parts.push({ type: "text", text: piece });
    }
    return parts;
}

/** A completion table as notes: one section per row, its first cell as the title. */
function table(
    from: number,
    to: number,
    wordLimit: string,
    title: string,
    rows: Array<{ heading?: string; lines: string[] }>,
): ReadingQuestionBlock {
    const sections: NotesSection[] = rows.map((row) => ({
        ...(row.heading ? { sectionTitle: row.heading } : {}),
        bulletStyle: "hyphen-plus",
        nodes: row.lines.map((l) =>
            l.startsWith("– ")
                ? { type: "bullet" as const, level: 0, parts: line(l.slice(2)) }
                : { type: "paragraph" as const, parts: line(l) },
        ),
    }));
    return {
        type: "notes",
        instruction: "Complete the table below.",
        instructionSub: `${wordLimit}\nWrite your answers in boxes ${boxes(from, to)} on your answer sheet.`,
        title,
        sections,
    };
}

/** Summary with one blank per item; `{n}` in the text marks question n. */
function summary(
    from: number,
    to: number,
    wordLimit: string,
    title: string,
    paragraphs: string[],
): ReadingQuestionBlock {
    return {
        type: "summary",
        instruction: "Complete the summary below.",
        instructionSub: `${wordLimit}\nWrite your answers in boxes ${boxes(from, to)} on your answer sheet.`,
        title,
        sections: [{ nodes: paragraphs.map((p) => ({ type: "paragraph" as const, parts: line(p) })) }],
    };
}

function summaryFromList(
    instruction: string,
    title: string,
    options: Array<[string, string]>,
    items: Array<[number, string, string]>,
): ReadingSummaryFromListBlock {
    return {
        type: "summaryFromList",
        instruction,
        title,
        options: options.map(([letter, text]) => ({ letter, text })),
        items: items.map(([qNum, prefix, suffix]) => ({ qNum, prefix, suffix })),
    };
}

const ONE_WORD = "Choose ONE WORD ONLY from the passage for each answer.";
const TWO_WORDS = "Choose NO MORE THAN TWO WORDS from the passage for each answer.";

// Cam 17 Test 3 (moved here from the old per-test patches in reading-content-repair.ts).
const CAM17_T3_TFNG: Array<{ qNum: number; text: string }> = [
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
];

const CAM17_T3_YNG: Array<{ qNum: number; text: string }> = [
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
];

// ─── fixes ─────────────────────────────────────────────────────────────────────

export const READING_BLOCK_FIXES: Record<string, ReadingBlockFixes> = {
    "cambridge-11|test-1": {
        // Falkirk Wheel: the diagram's labels as text.
        2: [
            diagram(20, 26, "Choose ONE WORD from the passage for each answer.", undefined, [
                [20, "A pair of ", " are lifted in order to shut out water from canal basin."],
                [21, "A ", " is taken out, enabling Wheel to rotate."],
                [22, "Hydraulic motors drive ", "."],
                [23, "A range of different-sized ", " ensures boat keeps upright."],
                [24, "Boat reaches top Wheel, then moves directly onto ", "."],
                [25, "Boat travels through tunnel beneath Roman ", "."],
                [26, "", " raise boat 11m to level of Union Canal."],
            ]),
        ],
    },

    "cambridge-11|test-2": {
        1: [
            matchList(
                "Look at the following statements (Questions 5-8) and the list of dates below.\n\nMatch each statement with the correct date, A-G.\n\nWrite the correct letter, A-G, in boxes 5-8 on your answer sheet.",
                "List of Dates",
                [["A", "1836"], ["B", "1840"], ["C", "1965"], ["D", "1967"], ["E", "1971"], ["F", "1979"], ["G", "1982"]],
                [
                    [5, "A search for the Mary Rose was launched."],
                    [6, "One person’s exploration of the Mary Rose site stopped."],
                    [7, "It was agreed that the hull of the Mary Rose should be raised."],
                    [8, "The site of the Mary Rose was found by chance."],
                ],
            ),
            diagram(
                9,
                13,
                TWO_WORDS,
                [
                    {
                        src: "/ielts/reading-diagrams/cambridge-11-test-2-q9-13.jpg",
                        alt: "Raising the hull of the Mary Rose: stages one and two",
                        width: 956,
                        height: 1048,
                    },
                ],
                [
                    [9, "", " attached to hull by wires"],
                    [10, "", " to prevent hull being sucked into mud"],
                    [11, "legs are placed into ", ""],
                    [12, "hull is lowered into ", ""],
                    [13, "", " used as extra cushioning"],
                ],
            ),
        ],
    },

    "cambridge-11|test-3": {
        2: [
            tfng(2, [
                [14, "Local gulls and migrating arctic terns behave in the same way when offered food."],
                [15, "Experts’ definitions of migration tend to vary according to their area of study."],
                [16, "Very few experts agree that the movement of aphids can be considered migration."],
                [17, "Aphids’ journeys are affected by changes in the light that they perceive."],
                [18, "Dingle’s aim is to distinguish between the migratory behaviours of different species."],
            ]),
        ],
    },

    "cambridge-13|test-2": {
        3: [
            matchList(
                "Look at the following statements (Questions 32-37) and the list of companies below.\n\nMatch each statement with the correct company, A, B, C or D.\n\nWrite the correct letter, A, B, C or D, in boxes 32-37 on your answer sheet.\n\nNB You may use any letter more than once.",
                "List of Companies",
                [["A", "Coach"], ["B", "Tesco"], ["C", "Nike"], ["D", "iToys"]],
                [
                    [32, "It turned the notion that its products could have harmful effects to its own advantage."],
                    [33, "It extended its offering by collaborating with another manufacturer."],
                    [34, "It implemented an incentive scheme to demonstrate its corporate social responsibility."],
                    [35, "It discovered that customers had a positive attitude towards dealing with difficult circumstances."],
                    [36, "It responded to a growing lifestyle trend in an unrelated product sector."],
                    [37, "It successfully avoided having to charge its customers less for its core products."],
                ],
            ),
        ],
    },

    "cambridge-13|test-3": {
        3: [
            matchList(
                "Look at the following statements (Questions 37-40) and the list of researchers below.\n\nMatch each statement with the correct researcher, A, B, C or D.\n\nWrite the correct letter, A, B, C or D, in boxes 37-40 on your answer sheet.\n\nNB You may use any letter more than once.",
                "List of Researchers",
                [["A", "Cameron Petrie"], ["B", "Ravindanath Singh"], ["C", "Yama Dixit"], ["D", "David Hodell"]],
                [
                    [37, "Finding further information about changes to environmental conditions in the region is vital."],
                    [38, "Examining previous patterns of behaviour may have long-term benefits."],
                    [39, "Rough calculations indicate the approximate length of a period of water shortage."],
                    [40, "Information about the decline of the Harappan Civilisation has been lacking."],
                ],
            ),
        ],
    },

    "cambridge-14|test-2": {
        2: [
            summary(19, 26, ONE_WORD, "Ventilation in 19th-century hospital wards", [
                "Professor Alan Short examined the work of John Shaw Billings, who influenced the architectural {19} of hospitals to ensure they had good ventilation. He calculated that {20} in the air coming from patients suffering from {21} would not have harmed other patients. He also found that the air in {22} in hospitals could change as often as in a modern operating theatre. He suggests that energy use could be reduced by locating more patients in {23} areas.",
                "A major reason for improving ventilation in 19th-century hospitals was the demand from the {24} for protection against bad air, known as {25}. These were blamed for the spread of disease for hundreds of years, including epidemics of {26} in London and Paris in the middle of the 19th century.",
            ]),
        ],
        3: [
            {
                type: "paragraphMatch",
                instruction:
                    "Reading Passage 3 has eight sections, A-H.\n\nChoose the correct heading for each section from the list of headings below.\n\nWrite the correct number, i-ix, in boxes 27-34 on your answer sheet.",
                letters: ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix"],
                listTitle: "List of Headings",
                headings: [
                    { letter: "i", text: "Complaints about the impact of a certain approach" },
                    { letter: "ii", text: "Fundamental beliefs that are in fact incorrect" },
                    { letter: "iii", text: "Early recommendations concerning business activities" },
                    { letter: "iv", text: "Organisations that put a new approach into practice" },
                    { letter: "v", text: "Companies that have suffered from changing their approach" },
                    { letter: "vi", text: "What people are increasingly expected to do" },
                    { letter: "vii", text: "How to achieve outcomes that are currently impossible" },
                    { letter: "viii", text: "Neither approach guarantees continuous improvement" },
                    { letter: "ix", text: "Evidence that a certain approach can have more disadvantages than advantages" },
                ],
                items: ["A", "B", "C", "D", "E", "F", "G", "H"].map((l, i) => ({ qNum: 27 + i, text: `Section ${l}` })),
            },
        ],
    },

    "cambridge-14|test-3": {
        1: [
            matchList(
                "Look at the following statements (Questions 7-13) and the list of theories below.\n\nMatch each statement with the correct theory, A, B or C.\n\nWrite the correct letter, A, B or C, in boxes 7-13 on your answer sheet.\n\nNB You may use any letter more than once.",
                "List of Theories",
                [["A", "Hamiltonian"], ["B", "Jeffersonian"], ["C", "Jacksonian"]],
                [
                    [7, "It is desirable for the same possibilities to be open to everyone."],
                    [8, "No section of society should have preferential treatment at the expense of another."],
                    [9, "People should only gain benefits on the basis of what they actually achieve."],
                    [10, "Variation in intelligence begins at birth."],
                    [11, "The more intelligent people should be in positions of power."],
                    [12, "Everyone can develop the same abilities."],
                    [13, "People of low intelligence are likely to lead uncontrolled lives."],
                ],
            ),
        ],
    },

    // Passage 3 was a copy of Cambridge 11 Test 4 (‘This Marvellous Invention’).
    "cambridge-14|test-4": {
        3: [
            tfng(3, [
                [27, "Rochman and her colleagues were the first people to research the problem of marine debris."],
                [28, "The creatures most in danger from ocean trash are certain seabirds."],
                [29, "The studies Rochman has reviewed have already proved that populations of some birds will soon become extinct."],
                [30, "Rochman analysed papers on the different kinds of danger caused by ocean trash."],
                [31, "Most of the research analysed by Rochman and her colleagues was badly designed."],
                [32, "One study examined by Rochman was expecting to find that mussels were harmed by eating plastic."],
                [33, "Some mussels choose to eat plastic in preference to their natural diet."],
            ]),
            table(34, 39, ONE_WORD, "Findings related to marine debris", [
                {
                    heading: "Studies of marine debris found the biggest threats were",
                    lines: ["– plastic (not metal or wood)", "– bits of debris that were {34} (harmful to animals)"],
                },
                { heading: "There was little research into", lines: ["– {35} e.g. from synthetic fibres."] },
                {
                    heading: "Drawbacks of the studies examined",
                    lines: [
                        "– most of them focused on individual animals, not entire {36}",
                        "– the {37} of plastic used in the lab did not always reflect those in the ocean",
                        "– there was insufficient information on",
                        "– numbers of animals which could be affected",
                        "– the impact of a reduction in numbers on the {38} of that species",
                        "– the impact on the ecosystem",
                    ],
                },
                {
                    lines: ["Rochman says more information is needed on the possible impact of future {39} (e.g. involving oil)."],
                },
            ]),
            multipleChoice(40, 40, [
                [40, "What would be the best title for this passage?", [
                    "Assessing the threat of marine debris",
                    "Marine debris: who is to blame?",
                    "A new solution to the problem of marine debris",
                    "Marine debris: the need for international action",
                ]],
            ]),
        ],
    },

    "cambridge-15|test-1": {
        1: [
            table(8, 13, ONE_WORD, "The history of nutmeg", [
                { heading: "Middle Ages", lines: ["Nutmeg was brought to Europe by the {8}"] },
                { heading: "16th century", lines: ["European nations took control of the nutmeg trade"] },
                {
                    heading: "17th century",
                    lines: [
                        "Demand for nutmeg grew, as it was believed to be effective against the disease known as the {9}",
                        "The Dutch",
                        "– took control of the Banda Islands",
                        "– restricted nutmeg production to a few areas",
                        "– put {10} on nutmeg to avoid it being cultivated outside the islands",
                        "– finally obtained the island of {11} from the British",
                    ],
                },
                {
                    heading: "Late 18th century",
                    lines: [
                        "1770 – nutmeg plants were secretly taken to {12}",
                        "1778 – half the Banda Islands’ nutmeg plantations were destroyed by a {13}",
                    ],
                },
            ]),
        ],
        3: [
            matchList(
                "Look at the following statements (Questions 33-37) and the list of explorers below.\n\nMatch each statement with the correct explorer, A-E.\n\nWrite the correct letter, A-E, in boxes 33-37 on your answer sheet.\n\nNB You may use any letter more than once.",
                "List of Explorers",
                [
                    ["A", "Peter Fleming"],
                    ["B", "Ran Fiennes"],
                    ["C", "Chris Bonington"],
                    ["D", "Robin Hanbury-Tenison"],
                    ["E", "Wilfred Thesiger"],
                ],
                [
                    [33, "He referred to the relevance of the form of transport used."],
                    [34, "He described feelings on coming back home after a long journey."],
                    [35, "He worked for the benefit of specific groups of people."],
                    [36, "He did not consider learning about oneself an essential part of exploration."],
                    [37, "He defined exploration as being both unique and of value to others."],
                ],
            ),
        ],
    },

    "cambridge-15|test-2": {
        3: [
            multipleChoice(27, 31, [
                [27, "When referring to laughter in the first paragraphs, the writer emphasises", [
                    "its impact on language.",
                    "its function in human culture.",
                    "its value to scientific research.",
                    "its universality in animal societies.",
                ]],
                [28, "What does the writer suggest about Charley Douglass?", [
                    "He understood the importance of enjoying humour in a group setting.",
                    "He believed that TV viewers at home needed to be told when to laugh.",
                    "He wanted his shows to appeal to audiences across the social spectrum.",
                    "He preferred shows where audiences were present in the recording studio.",
                ]],
                [29, "What makes the Santa Cruz study particularly significant?", [
                    "the various different types of laughter that were studied",
                    "the similar results produced by a wide range of cultures",
                    "the number of different academic disciplines involved",
                    "the many kinds of people whose laughter was recorded",
                ]],
                [30, "Which of the following happened in the San Diego study?", [
                    "Some participants became very upset.",
                    "Participants exchanged roles.",
                    "Participants who had not met before became friends.",
                    "Some participants were unable to laugh.",
                ]],
                [31, "In the fifth paragraph, what did the results of the San Diego study suggest?", [
                    "It is clear whether a dominant laugh is produced by a high- or low-status person.",
                    "Low-status individuals in a position of power will still produce submissive laughs.",
                    "The submissive laughs of low- and high-status individuals are surprisingly similar.",
                    "High-status individuals can always be identified by their way of laughing.",
                ]],
            ]),
            summaryFromList(
                "Complete the summary using the list of words, A-H, below.\n\nWrite the correct letter, A-H, in boxes 32-36 on your answer sheet.",
                "The benefits of humour",
                [
                    ["A", "laughter"],
                    ["B", "relaxing"],
                    ["C", "boring"],
                    ["D", "anxiety"],
                    ["E", "stimulating"],
                    ["F", "emotion"],
                    ["G", "enjoyment"],
                    ["H", "amusing"],
                ],
                [
                    [32, "In one study at Australian National University, randomly chosen groups of participants were shown one of three videos, each designed to generate a different kind of ", ". "],
                    [33, "When all participants were then given a deliberately frustrating task to do, it was found that those who had watched the ", " video persisted with the task for longer and tried harder to accomplish the task than either of the other two groups."],
                    [34, "A second study in which participants were asked to perform a particularly ", " task produced similar results. "],
                    [35, "According to researchers David Cheng and Lu Wang, these findings suggest that humour not only reduces ", " "],
                    [36, "and helps build social connections but it may also have a ", " effect on the body and mind."],
                ],
            ),
            // The source labels these TRUE / FALSE but asks about the writer's claims;
            // the answer key (YES / NO / NOT GIVEN) is right.
            yesNoNg(3, [
                [37, "Participants in the Santa Cruz study were more accurate at identifying the laughs of friends than those of strangers."],
                [38, "The researchers in the San Diego study were correct in their predictions regarding the behaviour of the high-status individuals."],
                [39, "The participants in the Australian National University study were given a fixed amount of time to complete the task focusing on employee profiles."],
                [40, "Cheng and Wang’s conclusions were in line with established notions regarding task performance."],
            ]),
        ],
    },

    "cambridge-15|test-4": {
        1: [
            // Two columns in the book: part of tree | traditional use.
            table(6, 8, TWO_WORDS, "Traditional uses of the huarango tree", [
                {
                    heading: "Part of tree → traditional use",
                    lines: ["– {6} → fuel", "– leaves and {7} → medicine", "– {8} → construction"],
                },
            ]),
        ],
        3: [
            multipleChoice(32, 34, [
                [32, "The main idea of the third paragraph is that environmental damage", [
                    "requires political action if it is to be stopped.",
                    "is the result of ignorance on the part of the public.",
                    "could be prevented by the action of ordinary people.",
                    "can only be stopped by educating business leaders.",
                ]],
                [33, "In the fourth paragraph, the writer describes ways in which the public can", [
                    "reduce their own individual impact on the environment.",
                    "learn more about the impact of business on the environment.",
                    "raise awareness of the effects of specific environmental disasters.",
                    "influence the environmental policies of businesses and governments.",
                ]],
                [34, "What pressure was exerted by big business in the case of the disease BSE?", [
                    "Meat packers stopped supplying hamburgers to fast-food chains.",
                    "A fast-food company forced their meat suppliers to follow the law.",
                    "Meat packers persuaded the government to reduce their expenses.",
                    "A fast-food company encouraged the government to introduce legislation.",
                ]],
            ]),
        ],
    },

    // The question stems had been replaced by option D.
    "cambridge-16|test-1": {
        3: [
            multipleChoice(27, 30, [
                [27, "The first paragraph tells us about", [
                    "the kinds of jobs that will be most affected by the growth of AI.",
                    "the extent to which AI will alter the nature of the work that people do.",
                    "the proportion of the world’s labour force who will have jobs in AI in the future.",
                    "the difference between ways that embodied and disembodied AI will impact on workers.",
                ]],
                [28, "According to the second paragraph, what is Stella Pachidi’s view of the ‘knowledge economy’?", [
                    "It is having an influence on the number of jobs available.",
                    "It is changing people’s attitudes towards their occupations.",
                    "It is the main reason why the production sector is declining.",
                    "It is a key factor driving current developments in the workplace.",
                ]],
                [29, "What did Pachidi observe at the telecommunications company?", [
                    "staff disagreeing with the recommendations of AI",
                    "staff feeling resentful about the intrusion of AI in their work",
                    "staff making sure that AI produces the results that they want",
                    "staff allowing AI to carry out tasks they ought to do themselves",
                ]],
                [30, "In his recently published research, Ewan McGaughey", [
                    "challenges the idea that redundancy is a negative thing.",
                    "shows the profound effect of mass unemployment on society.",
                    "highlights some differences between past and future job losses.",
                    "illustrates how changes in the job market can be successfully handled.",
                ]],
            ]),
        ],
    },

    "cambridge-16|test-3": {
        2: [
            summary(20, 22, ONE_WORD, "Interesting finds at an archaeological site", [
                "Organic materials such as animal skins and textiles are not discovered very often at archaeological sites. They have little protection against {20}, which means that they decay relatively quickly. But this is not always the case. If temperatures are low enough, fragile artefacts can be preserved for thousands of years.",
                "A team of archaeologists have been working in the mountains in Oppland in Norway to recover artefacts revealed by shrinking ice cover. In the past, there were trade routes through these mountains and {21} gathered there in the summer months to avoid being attacked by {22} on lower ground. The people who used these mountains left things behind and it is those objects that are of interest to archaeologists.",
            ]),
        ],
        3: [
            tfng(3, [
                [27, "The Cambridge scientists’ discovery of the ‘thermometer molecule’ caused surprise among other scientists."],
                [28, "The target for agricultural production by 2050 could be missed."],
                [29, "Wheat and rice suffer from a rise in temperatures."],
                [30, "It may be possible to develop crops that require less water."],
                [31, "Plants grow faster in sunlight than in shade."],
                [32, "Phytochromes change their state at the same speed day and night."],
            ]),
        ],
    },

    "cambridge-16|test-4": {
        2: [
            yesNoNg(2, [
                [23, "The medium we use to read can affect our choice of reading content."],
                [24, "Some age groups are more likely to lose their complex reading skills than others."],
                [25, "False information has become more widespread in today’s digital era."],
                [26, "We still have opportunities to rectify the problems that technology is presenting."],
            ]),
        ],
        1: [
            diagram(
                1,
                6,
                ONE_WORD,
                [
                    {
                        src: "/ielts/reading-diagrams/cambridge-16-test-4-q1-3.jpg",
                        alt: "The Persian Qanat Method",
                        width: 1024,
                        height: 500,
                    },
                    {
                        src: "/ielts/reading-diagrams/cambridge-16-test-4-q4-6.jpg",
                        alt: "Cross-section of a Roman Qanat Shaft",
                        width: 1024,
                        height: 626,
                    },
                ],
                [
                    [1, "", " to direct the tunnelling"],
                    [2, "water runs into a ", " used by local people"],
                    [3, "vertical shafts to remove earth and for ", ""],
                    [4, "", " made of wood or stone"],
                    [5, "", " attached to the plumb line"],
                    [6, "handholds and footholds used for ", ""],
                ],
            ),
        ],
        3: [
            multipleChoice(33, 35, [
                [33, "What is the writer doing in Section A?", [
                    "providing a solution to a concern",
                    "justifying an opinion about an issue",
                    "highlighting the existence of a problem",
                    "explaining the reasons for a phenomenon",
                ]],
                [34, "According to Section C, why might some people be reluctant to accept AI?", [
                    "They are afraid it will replace humans in decision-making jobs.",
                    "Its complexity makes them feel that they are at a disadvantage.",
                    "They would rather wait for the technology to be tested over a period of time.",
                    "Misunderstandings about how it works make it seem more challenging than it is.",
                ]],
                [35, "What does the writer say about the media in Section C of the text?", [
                    "It leads the public to be mistrustful of AI.",
                    "It devotes an excessive amount of attention to AI.",
                    "Its reports of incidents involving AI are often inaccurate.",
                    "It gives the impression that AI failures are due to designer error.",
                ]],
            ]),
        ],
    },

    "cambridge-17|test-3": {
        1: [
            {
                type: "trueFalseNg",
                instruction:
                    "Do the following statements agree with the information given in Reading Passage 1?\n\nIn boxes 6–13 on your answer sheet, write\n\nTRUE if the statement agrees with the information\nFALSE if the statement contradicts the information\nNOT GIVEN if there is no information on this",
                questions: CAM17_T3_TFNG,
            },
        ],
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
                questions: CAM17_T3_YNG,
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

    "cambridge-19|test-2": {
        3: [
            summaryFromList(
                "Complete the summary using the list of phrases, A-K, below.\n\nWrite the correct letter, A-K, in boxes 27-32 on your answer sheet.",
                "Maryam Mirzakhani",
                [
                    ["A", "appeal"],
                    ["B", "determined"],
                    ["C", "intrigued"],
                    ["D", "single"],
                    ["E", "achievement"],
                    ["F", "devoted"],
                    ["G", "involved"],
                    ["H", "unique"],
                    ["I", "innovative"],
                    ["J", "satisfaction"],
                    ["K", "intent"],
                ],
                [
                    [27, "Maryam Mirzakhani is regarded as ", " in the field of mathematics because she was the only female holder of the prestigious Fields Medal - a record that she retained at the time of her death. "],
                    [28, "However, maths held little ", " for her as a child "],
                    [29, "and in fact her performance was below average until she was ", " by a difficult puzzle that one of her siblings showed her."],
                    [30, "Later, as a professional mathematician, she had an inquiring mind and proved herself to be ", " when things did not go smoothly. "],
                    [31, "She said she got the greatest ", " from making ground-breaking discoveries "],
                    [32, "and in fact she was responsible for some extremely ", " mathematical studies."],
                ],
            ),
        ],
    },
};
