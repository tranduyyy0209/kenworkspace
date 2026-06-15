import type { PartContentMap } from "./listening-part-content";
import { cam10Test2Part1Nodes } from "./listening-cam10-test2-part1-nodes";
import { cam10Test3Part1Nodes } from "./listening-cam10-test3-part1-nodes";
import { cam10Test3Part4Nodes } from "./listening-cam10-test3-part4-nodes";
import {
    cam19Test1Part1Sections,
    cam19Test1Part4Sections,
} from "./listening-cam19-test1-notes-nodes";
export const listeningPartContentPatches: Record<string, Partial<PartContentMap>> = {
    "cambridge-11|test-3": {
        part3: {
            matching: {
                instruction:
                    "Which changes do they decide to make to each of the following drawings? Choose SIX answers from the box and write the correct letter, A–H, next to Questions 21–26.",
                options: [
                    { letter: "A", text: "add Malcolm" },
                    { letter: "B", text: "add movement" },
                    { letter: "C", text: "add a tiger" },
                    { letter: "D", text: "add people dancing" },
                    { letter: "E", text: "add grass" },
                    { letter: "F", text: "add scarves" },
                    { letter: "G", text: "show Malcolm crying" },
                    { letter: "H", text: "add trees" },
                ],
                items: [
                    { qNum: 21, text: "the cave" },
                    { qNum: 22, text: "the people dancing" },
                    { qNum: 23, text: "the people skating" },
                    { qNum: 24, text: "the scene outside the forest" },
                    { qNum: 25, text: "the boys and the girls" },
                    { qNum: 26, text: "the crowd of people" },
                    { qNum: 27, text: "how they planned the project" },
                    { qNum: 28, text: "how they had ideas for their stories" },
                    { qNum: 29, text: "an interpretation of their stories" },
                    { qNum: 30, text: "comments on the illustrations" },
                ],
            },
        },
    },
    "cambridge-12|test-2": {
        part3: {
            matching: {
                instruction: "Choose FIVE answers from the box and write the correct letter, A-G, next to Questions 26-30.",
                options: [
                    { letter: "A", text: "bullet points" },
                    { letter: "B", text: "film" },
                    { letter: "C", text: "notes" },
                    { letter: "D", text: "structure" },
                    { letter: "E", text: "student paper" },
                    { letter: "F", text: "textbook" },
                    { letter: "G", text: "documentary" },
                ],
                items: [
                    { qNum: 26, text: "He'll read a ___ and choose his topic." },
                    { qNum: 27, text: "He'll borrow a ___ from Beth." },
                    { qNum: 28, text: "He'll plan the ___ of the paper." },
                    { qNum: 29, text: "He'll read some source material and write ___." },
                    { qNum: 30, text: "He'll write the paper using ___." },
                ],
            },
        },
    },
    "cambridge-12|test-1": {
        part3: {
            notesCompletion: {
                instruction: "Complete the notes below.",
                instructionSub: "Write ONE WORD ONLY for each answer.",
                sections: [
                    {
                        title: "Study of local library: possible questions",
                        content: [
                            { text: "• whether it has a " },
                            { blank: 24 },
                            { text: " of its own\n• its policy regarding noise of various kinds\n• how it's affected by laws regarding all aspects of " },
                            { blank: 25 },
                            { text: "\n• how the design needs to take the " },
                            { blank: 26 },
                            { text: " of customers into account\n• what " },
                            { blank: 27 },
                            { text: " is required in case of accidents\n• why a famous person's " },
                            { blank: 28 },
                            { text: " is located in the library\n• whether it has a " },
                            { blank: 29 },
                            { text: " of local organisations\n• how it's different from a library in a " },
                            { blank: 30 },
                        ],
                    },
                ],
            },
        },
    },
    "cambridge-19|test-1": {
        part1: {
            instruction: "Complete the notes below.",
            instructionSub: "Write ONE WORD AND/OR A NUMBER for each answer",
            sections: cam19Test1Part1Sections,
        },
        part3: {
            matching: {
                instruction: "What is the students' opinion about each of the following food trends? Choose SIX answers from the box and write the correct letter, A-H, next to Questions 25-30.",
                options: [
                    { letter: "A", text: "This is only relevant to young people." },
                    { letter: "B", text: "This may have disappointing results." },
                    { letter: "C", text: "This already seems to be widespread." },
                    { letter: "D", text: "Retailers should do more to encourage this." },
                    { letter: "E", text: "More financial support is needed for this." },
                    { letter: "F", text: "Most people know little about this." },
                    { letter: "G", text: "There should be stricter regulations about this." },
                    { letter: "H", text: "This could be dangerous." },
                ],
                items: [
                    { qNum: 25, text: "Use of local products" },
                    { qNum: 26, text: "Reduction in unnecessary packaging" },
                    { qNum: 27, text: "Gluten-free and lactose-free food" },
                    {
                        qNum: 28,
                        text: "Use of branded products related to celebrity chefs",
                    },
                    {
                        qNum: 29,
                        text: "Development of 'ghost kitchens' for takeaway food",
                    },
                    {
                        qNum: 30,
                        text: "Use of mushrooms for common health concerns",
                    },
                ],
            },
        },
        part4: {
            instruction: "Complete the notes below.",
            instructionSub: "Write ONE WORD AND/OR A NUMBER for each answer",
            sections: cam19Test1Part4Sections,
        },
    },
    "cambridge-10|test-3": {
        part1: {
            instruction: "Complete the form below.",
            instructionSub: "Write ONE WORD AND/OR A NUMBER for each answer",
            sections: [
                {
                    title: "Early Learning Childcare Centre\nEnrolment Form",
                    nodes: cam10Test3Part1Nodes,
                },
            ],
        },
        part2: {
            chooseTwoBlocks: [
                {
                    instruction: "Choose TWO letters, A-E.",
                    question:
                        "Which TWO things does Alice say about the Dolphin Conservation Trust?",
                    options: [
                        {
                            letter: "A",
                            text: "Children make up most of the membership.",
                        },
                        {
                            letter: "B",
                            text: "It’s the country’s largest conservation organisation.",
                        },
                        {
                            letter: "C",
                            text: "It helps finance campaigns for changes in fishing practices.",
                        },
                        {
                            letter: "D",
                            text: "It employs several dolphin experts full-time.",
                        },
                        {
                            letter: "E",
                            text: "Volunteers help in various ways.",
                        },
                    ],
                    qNums: [11, 12],
                },
            ],
            singleChoice: {
                instruction: "Choose the correct letter, A, B or C.",
                questions: [
                    {
                        qNum: 13,
                        text: "Why is Alice so pleased the Trust has won the Charity Commission award?",
                        options: [
                            {
                                letter: "A",
                                text: "It has brought in extra money.",
                            },
                            {
                                letter: "B",
                                text: "It made the work of the trust better known.",
                            },
                            {
                                letter: "C",
                                text: "It has attracted more members.",
                            },
                        ],
                    },
                    {
                        qNum: 14,
                        text: "Alice says oil exploration causes problems to dolphins because of",
                        options: [
                            { letter: "A", text: "noise." },
                            { letter: "B", text: "oil leaks." },
                            { letter: "C", text: "movement of ships." },
                        ],
                    },
                    {
                        qNum: 15,
                        text: "Alice became interested in dolphins when",
                        options: [
                            {
                                letter: "A",
                                text: "she saw one swimming near her home.",
                            },
                            {
                                letter: "B",
                                text: "she heard a speaker at her school.",
                            },
                            {
                                letter: "C",
                                text: "she read a book about them.",
                            },
                        ],
                    },
                ],
            },
            matchingRole: {
                instruction:
                    "Which dolphin does Alice make each of the following comments about?",
                instructionSub:
                    "Write the correct letter, A, B, C or D, next to questions",
                optionsHeading: "Dolphins",
                itemsHeading: "Comments",
                itemsBullet: true,
                options: [
                    { letter: "A", text: "Moondancer" },
                    { letter: "B", text: "Echo" },
                    { letter: "C", text: "Kiwi" },
                    { letter: "D", text: "Samson" },
                ],
                items: [
                    { qNum: 16, text: "It has not been seen this year." },
                    {
                        qNum: 17,
                        text: "It is photographed more than the others.",
                    },
                    { qNum: 18, text: "It is always very energetic." },
                    { qNum: 19, text: "It is the newest one in the scheme." },
                    { qNum: 20, text: "It has an unusual shape." },
                ],
            },
        },
        part3: {
            singleChoice: {
                instruction: "Choose the correct letter, A, B or C.",
                title: "Theatre Studies Course",
                questions: [
                    {
                        qNum: 21,
                        text: "What helped Rob to prepare to play the character of a doctor?",
                        options: [
                            {
                                letter: "A",
                                text: "the stories his grandfather told him",
                            },
                            {
                                letter: "B",
                                text: "the times when he watched his grandfather working",
                            },
                            {
                                letter: "C",
                                text: "the way he imagined his grandfather at work",
                            },
                        ],
                    },
                    {
                        qNum: 22,
                        text: "In the play’s first scene, the boredom of village life was suggested by",
                        options: [
                            {
                                letter: "A",
                                text: "repetition of words and phrases.",
                            },
                            {
                                letter: "B",
                                text: "scenery painted in dull colours.",
                            },
                            {
                                letter: "C",
                                text: "long pauses within conversations.",
                            },
                        ],
                    },
                    {
                        qNum: 23,
                        text: "What has Rob learned about himself through working in a group?",
                        options: [
                            {
                                letter: "A",
                                text: "He likes to have clear guidelines.",
                            },
                            {
                                letter: "B",
                                text: "He copes well with stress.",
                            },
                            {
                                letter: "C",
                                text: "He thinks he is a good leader.",
                            },
                        ],
                    },
                    {
                        qNum: 24,
                        text: "To support the production, research material was used which described",
                        options: [
                            { letter: "A", text: "political developments." },
                            { letter: "B", text: "changing social attitudes." },
                            { letter: "C", text: "economic transformations." },
                        ],
                    },
                    {
                        qNum: 25,
                        text: "What problem did the students overcome in the final rehearsal?",
                        options: [
                            {
                                letter: "A",
                                text: "one person forgetting their words",
                            },
                            { letter: "B", text: "an equipment failure" },
                            { letter: "C", text: "the injury of one character" },
                        ],
                    },
                ],
            },
            matching: {
                instruction:
                    "What action is needed for the following stages in doing the ‘year abroad’ option?",
                instructionSub:
                    "Choose FIVE answers from the box and write the correct letter, A-G, next to questions",
                itemsHeading: "Stages in doing the ‘year abroad’ option",
                optionsHeading: "Action",
                itemsBullet: true,
                optionsPlainList: true,
                options: [
                    { letter: "A", text: "be on time" },
                    { letter: "B", text: "get a letter of recommendation" },
                    { letter: "C", text: "plan for the final year" },
                    {
                        letter: "D",
                        text: "make sure the institution’s focus is relevant",
                    },
                    { letter: "E", text: "show ability in Theatre Studies" },
                    { letter: "F", text: "make travel arrangements and bookings" },
                    { letter: "G", text: "ask for help" },
                ],
                items: [
                    { qNum: 26, text: "in the second year of the course" },
                    { qNum: 27, text: "when first choosing where to go" },
                    { qNum: 28, text: "when sending in your choices" },
                    { qNum: 29, text: "when writing your personal statement" },
                    { qNum: 30, text: "when doing the year abroad" },
                ],
            },
        },
        part4: {
            instruction: "Complete the notes below.",
            instructionSub: "Write ONE WORD ONLY for each answer",
            title: "‘Self-regulatory focus theory’ and leadership",
            sections: [
                {
                    title: "",
                    nodes: cam10Test3Part4Nodes,
                },
            ],
        },
    },
    "cambridge-10|test-2": {
        part1: {
            instruction: "Complete the notes below.",
            instructionSub: "Write ONE WORD AND/OR A NUMBER for each answer",
            sections: [
                {
                    title: "Transport Survey",
                    nodes: cam10Test2Part1Nodes,
                },
            ],
        },
        part3: {
            singleChoice: {
                instruction: "Choose the correct letter, A, B or C.",
                questions: [
                    {
                        qNum: 25,
                        text: "According to Victor and Olivia, academics thought that Polynesian migration from the east was impossible due to",
                        options: [
                            {
                                letter: "A",
                                text: "the fact that Eastern countries were far away.",
                            },
                            {
                                letter: "B",
                                text: "the lack of materials for boat building.",
                            },
                            {
                                letter: "C",
                                text: "the direction of the winds and currents.",
                            },
                        ],
                    },
                    {
                        qNum: 26,
                        text: "Which do the speakers agree was the main reason for Heyerdahl's raft journey?",
                        options: [
                            { letter: "A", text: "to overcome a research setback" },
                            { letter: "B", text: "to demonstrate a personal quality" },
                            { letter: "C", text: "to test a new theory" },
                        ],
                    },
                    {
                        qNum: 27,
                        text: "What was most important to Heyerdahl about his raft journey?",
                        options: [
                            {
                                letter: "A",
                                text: "the fact that he was the first person to do it",
                            },
                            { letter: "B", text: "the speed of crossing the Pacific" },
                            {
                                letter: "C",
                                text: "the use of authentic construction methods",
                            },
                        ],
                    },
                    {
                        qNum: 28,
                        text: "Why did Heyerdahl go to Easter Island?",
                        options: [
                            { letter: "A", text: "to build a stone statue" },
                            { letter: "B", text: "to sail a reed boat" },
                            { letter: "C", text: "to learn the local language" },
                        ],
                    },
                    {
                        qNum: 29,
                        text: "In Olivia's opinion, Heyerdahl's greatest influence was on",
                        options: [
                            { letter: "A", text: "theories about Polynesian origins." },
                            {
                                letter: "B",
                                text: "the development of archaeological methodology.",
                            },
                            {
                                letter: "C",
                                text: "establishing archaeology as an academic subject.",
                            },
                        ],
                    },
                    {
                        qNum: 30,
                        text: "Which criticism do the speakers make of William Oliver's textbook?",
                        options: [
                            { letter: "A", text: "Its style is out of date." },
                            { letter: "B", text: "Its content is over-simplified." },
                            { letter: "C", text: "Its methodology is flawed." },
                        ],
                    },
                ],
            },
        },
    },
    "cambridge-12|test-3": {
        part2: {
            tableCompletion: {
                instruction: "Complete the table below.",
                instructionSub: "Write ONE WORD ONLY for each answer.",
                title: "Fitness Holidays",
                columns: ["Location", "Main focus", "Other comments"],
                rows: [
                    {
                        name: [{ text: "Ireland and Italy" }],
                        costs: [{ text: "general fitness" }],
                        notes: [
                            { text: "personally designed programme; also reduces " },
                            { blank: 18 },
                        ],
                    },
                    {
                        name: [{ text: "Greece" }],
                        costs: [{ blank: 19 }, { text: " control" }],
                        notes: [{ text: "includes exercise on the beach" }],
                    },
                    {
                        name: [{ text: "Morocco" }],
                        costs: [{ text: "mountain biking" }],
                        notes: [
                            { text: "wide variety of levels; one holiday specially designed for " },
                            { blank: 20 },
                        ],
                    },
                ],
            },
        },
        part3: {
            matching: {
                instruction: "Complete the flow-chart below. Choose SIX answers from the box and write the correct letter, A-H, next to Questions 21-26.",
                options: [
                    { letter: "A", text: "patterns" },
                    { letter: "B", text: "names" },
                    { letter: "C", text: "sources" },
                    { letter: "D", text: "questions" },
                    { letter: "E", text: "employees" },
                    { letter: "F", text: "solutions" },
                    { letter: "G", text: "headings" },
                    { letter: "H", text: "officials" },
                ],
                items: [
                    {
                        qNum: 21,
                        text: "Locate and read relevant articles, noting key information and also ___",
                    },
                    {
                        qNum: 22,
                        text: "Select interviewees – these may be site ___",
                    },
                    { qNum: 23, text: "… visitors or city ___" },
                    {
                        qNum: 24,
                        text: "Check whether ___ of interviewees can be used.",
                    },
                    {
                        qNum: 25,
                        text: "Select relevant information and try to identify ___",
                    },
                    { qNum: 26, text: "Do NOT end with ___" },
                ],
            },
        },
    },
    "cambridge-12|test-4": {
        part3: {
            notesCompletion: {
                instruction: "Complete the table below.",
                instructionSub: "Write ONE WORD ONLY for each answer.",
                sections: [
                    {
                        title: "Presentation of film adaptations of Shakespeare's plays",
                        content: [
                            {
                                text: "Introduce Giannetti's book containing a ",
                            },
                            { blank: 21 },
                            {
                                text: " of adaptations (work still to do: organise notes).\nAsk class to suggest the ",
                            },
                            { blank: 22 },
                            {
                                text: " adaptations.\nPresent Rachel Malchow's ideas — prepare some ",
                            },
                            { blank: 23 },
                            {
                                text: ".\nDiscuss relationship between adaptations and ",
                            },
                            { blank: 24 },
                            { text: " at the time of making the film." },
                        ],
                    },
                ],
            },
            matching: {
                instruction: "What do the speakers say about each of the following films? Choose SIX answers from the box and write the correct letter, A-G, next to Questions 25-30.",
                options: [
                    { letter: "A", text: "clearly shows the historical period" },
                    { letter: "B", text: "contains only parts of the play" },
                    { letter: "C", text: "is too similar to another kind of film" },
                    { letter: "D", text: "turned out to be unpopular with audiences" },
                    {
                        letter: "E",
                        text: "presents the play in a different period from the original",
                    },
                    { letter: "F", text: "sets the original in a different country" },
                    { letter: "G", text: "incorporates a variety of art forms" },
                ],
                items: [
                    { qNum: 25, text: "Ran" },
                    { qNum: 26, text: "Much Ado About Nothing" },
                    { qNum: 27, text: "Romeo & Juliet" },
                    { qNum: 28, text: "Hamlet" },
                    { qNum: 29, text: "Prospero's Books" },
                    { qNum: 30, text: "Looking for Richard" },
                ],
            },
        },
    },
    "cambridge-13|test-1": {
        part3: {
            matching: {
                instruction: "Complete the flow-chart below. Choose FIVE answers from the box and write the correct letter, A-H, next to Questions 26-30.",
                options: [
                    { letter: "A", text: "container" },
                    { letter: "B", text: "soil" },
                    { letter: "C", text: "weight" },
                    { letter: "D", text: "condition" },
                    { letter: "E", text: "height" },
                    { letter: "F", text: "colour" },
                    { letter: "G", text: "types" },
                    { letter: "H", text: "depths" },
                ],
                items: [
                    { qNum: 26, text: "Select seeds of different ___ and sizes." },
                    { qNum: 27, text: "Measure and record the ___ and size of each one." },
                    { qNum: 28, text: "Decide on the ___ to be used." },
                    { qNum: 29, text: "Use a different ___ for each seed and label it." },
                    { qNum: 30, text: "After about 3 weeks, record the plant's ___." },
                ],
            },
        },
    },
    "cambridge-11|test-2": {
        part3: {
            chooseTwoBlocks: [
                {
                    instruction: "Choose TWO letters, A-E.",
                    question: "Which TWO problems affecting organisms in the splash zone are mentioned?",
                    options: [
                        { letter: "A", text: "lack of water" },
                        { letter: "B", text: "strong winds" },
                        { letter: "C", text: "lack of food" },
                        { letter: "D", text: "high temperatures" },
                        { letter: "E", text: "large waves" },
                    ],
                    qNums: [27, 28],
                },
                {
                    instruction: "Choose TWO letters, A-E.",
                    question: "Which TWO reasons for possible error will they include in their report?",
                    options: [
                        {
                            letter: "A",
                            text: "inaccurate records of the habitat of organisms",
                        },
                        {
                            letter: "B",
                            text: "influence on behaviour of organisms by observer",
                        },
                        {
                            letter: "C",
                            text: "incorrect identification of some organisms",
                        },
                        {
                            letter: "D",
                            text: "making generalisations from a small sample",
                        },
                        { letter: "E", text: "missing some organisms when counting" },
                    ],
                    qNums: [29, 30],
                },
            ],
        },
    },
    "cambridge-18|test-3": {
        part1: {
            instruction: "Complete the form below.",
            instructionSub: "Write ONE WORD AND/OR A NUMBER for each answer",
            table: {
                title: "Photography competitions",
                columns: [
                    "Title of competition",
                    "Instructions",
                    "Feedback to Dan",
                ],
                rows: [
                    {
                        name: [{ text: "‘" }, { blank: 5 }, { text: "’" }],
                        costs: [{ text: "A scene in the home" }],
                        notes: [
                            {
                                text: "The picture’s composition was not good.",
                            },
                        ],
                    },
                    {
                        name: [{ text: "‘Beautiful Sunsets’" }],
                        costs: [
                            { text: "Scene must show some " },
                            { blank: 6 },
                        ],
                        notes: [
                            { text: "The " },
                            { blank: 7 },
                            { text: " was wrong." },
                        ],
                    },
                    {
                        name: [{ text: "‘" }, { blank: 8 }, { text: "’" }],
                        costs: [{ text: "Scene must show " }, { blank: 9 }],
                        notes: [
                            { text: "The photograph was too " },
                            { blank: 10 },
                            { text: "." },
                        ],
                    },
                ],
            },
            sections: [
                {
                    title: "Wayside Camera Club\nmembership form",
                    content: [
                        { text: "Name:  Dan Green\n" },
                        { text: "Email address:  dan1068@market.com\n" },
                        { text: "Home address:  52 " },
                        { blank: 1 },
                        { text: " Street, Peacetown\n" },
                        { text: "Heard about us:  from a " },
                        { blank: 2 },
                        { text: "\n" },
                        {
                            text: "Reasons for joining:  to enter competitions to ",
                        },
                        { blank: 3 },
                        { text: "\n" },
                        { text: "Type of membership: " },
                        { blank: 4 },
                        { text: " membership (£30)\n" },
                    ],
                },
            ],
        },
        part4: {
            instruction: "Complete the notes below.",
            instructionSub: "Write ONE WORD AND/OR A NUMBER for each answer",
            sections: [
                {
                    title: "A Space Traffic Management system",
                    nodes: [
                        {
                            type: "bullet",
                            level: 0,
                            parts: [
                                {
                                    type: "text",
                                    text: "is a concept similar to Air Traffic Control, but for satellites rather than planes.",
                                },
                            ],
                        },
                        {
                            type: "bullet",
                            level: 0,
                            parts: [
                                {
                                    type: "text",
                                    text: "would aim to set up legal and ",
                                },
                                { type: "blank", qNum: 31 },
                                {
                                    type: "text",
                                    text: " ways of improving safety.",
                                },
                            ],
                        },
                        {
                            type: "bullet",
                            level: 0,
                            parts: [
                                {
                                    type: "text",
                                    text: "does not actually exist at present.",
                                },
                            ],
                        },
                    ],
                },
                {
                    title: "Problems in developing effective Space Traffic Management",
                    nodes: [
                        {
                            type: "bullet",
                            level: 0,
                            parts: [
                                {
                                    type: "text",
                                    text: "Satellites are now quite ",
                                },
                                { type: "blank", qNum: 32 },
                                {
                                    type: "text",
                                    text: " and therefore more widespread (e.g. there are constellations made up of ",
                                },
                                { type: "blank", qNum: 33 },
                                { type: "text", text: " of satellites)." },
                            ],
                        },
                        {
                            type: "bullet",
                            level: 0,
                            parts: [
                                {
                                    type: "text",
                                    text: "At present, satellites are not required to transmit information to help with their ",
                                },
                                { type: "blank", qNum: 34 },
                                { type: "text", text: "." },
                            ],
                        },
                        {
                            type: "bullet",
                            level: 0,
                            parts: [
                                {
                                    type: "text",
                                    text: "There are few systems for ",
                                },
                                { type: "blank", qNum: 35 },
                                { type: "text", text: " satellites." },
                            ],
                        },
                        {
                            type: "bullet",
                            level: 0,
                            parts: [
                                {
                                    type: "text",
                                    text: "Small pieces of debris may be difficult to identify.",
                                },
                            ],
                        },
                        {
                            type: "bullet",
                            level: 0,
                            parts: [
                                {
                                    type: "text",
                                    text: "Operators may be unwilling to share details of satellites used for ",
                                },
                                { type: "blank", qNum: 36 },
                                {
                                    type: "text",
                                    text: " or commercial reasons.",
                                },
                            ],
                        },
                        {
                            type: "bullet",
                            level: 0,
                            parts: [
                                {
                                    type: "text",
                                    text: "It may be hard to collect details of the object’s ",
                                },
                                { type: "blank", qNum: 37 },
                                { type: "text", text: " at a given time." },
                            ],
                        },
                        {
                            type: "bullet",
                            level: 0,
                            parts: [
                                {
                                    type: "text",
                                    text: "Scientists can only make a ",
                                },
                                { type: "blank", qNum: 38 },
                                {
                                    type: "text",
                                    text: " about where the satellite will go.",
                                },
                            ],
                        },
                    ],
                },
                {
                    title: "Solutions",
                    nodes: [
                        {
                            type: "bullet",
                            level: 0,
                            parts: [
                                {
                                    type: "text",
                                    text: "Common standards should be agreed on for the presentation of information.",
                                },
                            ],
                        },
                        {
                            type: "bullet",
                            level: 0,
                            parts: [
                                {
                                    type: "text",
                                    text: "The information should be combined in one ",
                                },
                                { type: "blank", qNum: 39 },
                                { type: "text", text: "." },
                            ],
                        },
                        {
                            type: "bullet",
                            level: 0,
                            parts: [
                                {
                                    type: "text",
                                    text: "A coordinated system must be designed to create ",
                                },
                                { type: "blank", qNum: 40 },
                                { type: "text", text: " in its users." },
                            ],
                        },
                    ],
                },
            ],
        },
    },
    "cambridge-16|test-2": {
        part3: {
            notesCompletion: {
                instruction: "Complete the flow chart below.",
                instructionSub: "Write ONE WORD ONLY for each answer.",
                sections: [
                    {
                        title: "Assignment plan",
                        content: [
                            {
                                text: "Research question: Is there a relationship between hours of sleep and number of dreams?\n\nSample: Twelve students from the ",
                            },
                            { blank: 25 },
                            { text: " department.\n\nMethodology: Self-reporting.\n\nProcedure: Answers on " },
                            { blank: 26 },
                            {
                                text: ".\n\nCheck ethical guidelines for working with ",
                            },
                            { blank: 27 },
                            {
                                text: ". Ensure that risk is assessed and ",
                            },
                            { blank: 28 },
                            {
                                text: " is kept to a minimum.\n\nAnalyse the results: Calculate the correlation and make a ",
                            },
                            { blank: 29 },
                            { text: ".\n\n" },
                            { blank: 30 },
                            { text: " the research" },
                        ],
                    },
                ],
            },
        },
    },
    "cambridge-14|test-3": {
        part3: {
            notesCompletion: {
                instruction: "Complete the notes below.",
                instructionSub: "Write ONE WORD AND/OR A NUMBER for each answer.",
                sections: [
                    {
                        title: "Background on school marching band",
                        content: [
                            { text: "It consists of around " },
                            { blank: 21 },
                            { text: " students.\nIt is due to play in a " },
                            { blank: 22 },
                            { text: " band competition.\nIt has been invited to play in the town's " },
                            { blank: 23 },
                            { text: ".\nThey have listened to a talk by a " },
                            { blank: 24 },
                            { text: ".\nJoe will discuss a " },
                            { blank: 25 },
                            { text: " with the band.\nJoe hopes the band will attend a " },
                            { blank: 26 },
                            { text: " next month." },
                        ],
                    },
                ],
            },
        },
    },
    "cambridge-15|test-1": {
        part2: {
            tableCompletion: {
                instruction: "Complete the table below.",
                instructionSub: "Write ONE WORD AND/OR A NUMBER for each answer.",
                title: "Timetable for Isle of Man holiday",
                columns: ["Day", "Activity", "Notes"],
                rows: [
                    {
                        name: [{ text: "Day 1" }],
                        costs: [{ text: "Arrive" }],
                        notes: [
                            { text: "Introduction by manager; hotel dining room has view of the " },
                            { blank: 15 },
                        ],
                    },
                    {
                        name: [{ text: "Day 2" }],
                        costs: [{ text: "Tynwald Exhibition and Peel" }],
                        notes: [
                            { text: "Tynwald may have been founded in " },
                            { blank: 16 },
                            { text: ", not 979" },
                        ],
                    },
                    {
                        name: [{ text: "Day 3" }],
                        costs: [{ text: "Trip to Snaefell" }],
                        notes: [
                            { text: "Train to the " },
                            { blank: 17 },
                            { text: " of Snaefell" },
                        ],
                    },
                    {
                        name: [{ text: "Day 4" }],
                        costs: [{ text: "Free day" }],
                        notes: [
                            { text: "Company provides a " },
                            { blank: 18 },
                            { text: " for local transport and heritage sites" },
                        ],
                    },
                    {
                        name: [{ text: "Day 5" }],
                        costs: [
                            { text: "Take the " },
                            { blank: 19 },
                            { text: " railway train from Douglas to Port Erin" },
                        ],
                        notes: [
                            { text: "Coach to Castletown – former " },
                            { blank: 20 },
                            { text: " has old castle" },
                        ],
                    },
                ],
            },
        },
    },
    "cambridge-15|test-3": {
        part3: {
            notesCompletion: {
                instruction: "Complete the notes below.",
                instructionSub: "Write ONE WORD ONLY for each answer.",
                sections: [
                    {
                        title: "What Hazel should analyse about items in newspapers",
                        content: [
                            { text: "what " },
                            { blank: 21 },
                            { text: " the item is on\nthe " },
                            { blank: 22 },
                            { text: " of the item, including the headline\nany " },
                            { blank: 23 },
                            { text: " accompanying the item\nthe " },
                            { blank: 24 },
                            { text: " of the item, e.g. what's made prominent\nthe writer's main " },
                            { blank: 25 },
                            { text: "\nthe " },
                            { blank: 26 },
                            { text: " the writer may make about the reader" },
                        ],
                    },
                ],
            },
        },
    },
    "cambridge-19|test-3": {
        part3: {
            matching: {
                instruction:
                    "Complete the flowchart below.\nChoose FIVE answers from the box and write the correct letter, A–H, next to Questions 26–30.",
                options: [
                    { letter: "A", text: "size" },
                    { letter: "B", text: "escape" },
                    { letter: "C", text: "age" },
                    { letter: "D", text: "water" },
                    { letter: "E", text: "cereal" },
                    { letter: "F", text: "calculations" },
                    { letter: "G", text: "changes" },
                    { letter: "H", text: "colour" },
                ],
                items: [
                    { qNum: 26, text: "Choose mice which are all the same" },
                    { qNum: 27, text: "Divide the mice into two groups, each with a different" },
                    { qNum: 28, text: "Feed group B the same, but also sugar contained in" },
                    { qNum: 29, text: "Place them in a weighing chamber to prevent" },
                    { qNum: 30, text: "Do all necessary" },
                ],
            },
        },
    },
    "cambridge-20|test-2": {
        part2: {
            matchingRole: {
                instruction:
                    "What is the role of the volunteers in each of the following activities?",
                instructionSub:
                    "Choose SIX answers from the box and write the correct letter, A–I, next to Questions 11–16.",
                title: "Community Volunteering and Local Festival Events",
                optionsHeading: "Role",
                itemsHeading: "Activity",
                sideBySide: true,
                optionsOnLeft: true,
                options: [
                    { letter: "A", text: "providing entertainment" },
                    { letter: "B", text: "providing publicity about a council service" },
                    { letter: "C", text: "contacting local businesses" },
                    { letter: "D", text: "giving advice to visitors" },
                    { letter: "E", text: "collecting feedback on events" },
                    { letter: "F", text: "selling tickets" },
                    { letter: "G", text: "introducing guest speakers at an event" },
                    {
                        letter: "H",
                        text: "encouraging cooperation between local organisations",
                    },
                    { letter: "I", text: "helping people find their seats" },
                ],
                items: [
                    { qNum: 11, text: "walking around the town centre" },
                    { qNum: 12, text: "helping at concerts" },
                    { qNum: 13, text: "getting involved with community groups" },
                    { qNum: 14, text: "helping with a magazine" },
                    { qNum: 15, text: "participating at lunches for retired people" },
                    { qNum: 16, text: "helping with the website" },
                ],
            },
            singleChoice: {
                instruction: "Choose the correct letter, A, B or C.",
                questions: [
                    {
                        qNum: 17,
                        text: "Which event requires the largest number of volunteers?",
                        options: [
                            { letter: "A", text: "the music festival" },
                            { letter: "B", text: "the science festival" },
                            { letter: "C", text: "the book festival" },
                        ],
                    },
                    {
                        qNum: 18,
                        text: "What is the most important requirement for volunteers at the festivals?",
                        options: [
                            { letter: "A", text: "interpersonal skills" },
                            { letter: "B", text: "personal interest in the event" },
                            { letter: "C", text: "flexibility" },
                        ],
                    },
                    {
                        qNum: 19,
                        text: "New volunteers will start working in the week beginning",
                        options: [
                            { letter: "A", text: "2 September." },
                            { letter: "B", text: "9 September." },
                            { letter: "C", text: "23 September." },
                        ],
                    },
                    {
                        qNum: 20,
                        text: "What is the next annual event for volunteers?",
                        options: [
                            { letter: "A", text: "a boat trip" },
                            { letter: "B", text: "a barbecue" },
                            { letter: "C", text: "a party" },
                        ],
                    },
                ],
            },
        },
        part3: {
            matching: {
                instruction:
                    "What is Rosie and Colin's opinion about each of the following aspects of human geography?",
                instructionSub:
                    "Choose FIVE answers from the box and write the correct letter, A–G, next to Questions 21–25.",
                title: "Urban Development and Human Geography Discussion",
                optionsHeading: "Opinion",
                itemsHeading: "Aspect of human geography",
                sideBySide: true,
                optionsOnLeft: true,
                options: [
                    { letter: "A", text: "The information given about this was too vague." },
                    { letter: "B", text: "This may not be relevant to their course." },
                    {
                        letter: "C",
                        text: "This will involve only a small number of statistics.",
                    },
                    { letter: "D", text: "It will be easy to find facts about this." },
                    { letter: "E", text: "The facts about this may not be reliable." },
                    { letter: "F", text: "No useful research has been done on this." },
                    {
                        letter: "G",
                        text: "The information provided about this was interesting.",
                    },
                ],
                items: [
                    { qNum: 21, text: "Population" },
                    { qNum: 22, text: "Health" },
                    { qNum: 23, text: "Economies" },
                    { qNum: 24, text: "Culture" },
                    { qNum: 25, text: "Poverty" },
                ],
            },
            singleChoice: {
                instruction: "Choose the correct letter, A, B or C.",
                questions: [
                    {
                        qNum: 26,
                        text: "Rosie says that in her own city the main problem is",
                        options: [
                            { letter: "A", text: "crime" },
                            { letter: "B", text: "housing" },
                            { letter: "C", text: "unemployment" },
                        ],
                    },
                    {
                        qNum: 27,
                        text: "What recent additions to the outskirts of their cities are both students happy about?",
                        options: [
                            { letter: "A", text: "conference centres" },
                            { letter: "B", text: "sports centres" },
                            { letter: "C", text: "retail centres" },
                        ],
                    },
                    {
                        qNum: 28,
                        text: "The students agree that developing disused industrial sites may",
                        options: [
                            { letter: "A", text: "have unexpected costs." },
                            { letter: "B", text: "damage the urban environment." },
                            {
                                letter: "C",
                                text: "destroy valuable historical buildings.",
                            },
                        ],
                    },
                    {
                        qNum: 29,
                        text: "The students will mention Masdar City as an example of an attempt to achieve",
                        options: [
                            {
                                letter: "A",
                                text: "daily collections for waste recycling.",
                            },
                            { letter: "B", text: "sustainable energy use." },
                            { letter: "C", text: "free transport for everyone." },
                        ],
                    },
                    {
                        qNum: 30,
                        text: "When discussing the ecotown of Greenhill Abbots, Colin is uncertain about",
                        options: [
                            { letter: "A", text: "what its objectives were." },
                            { letter: "B", text: "why there was opposition to it." },
                            {
                                letter: "C",
                                text: "how much of it has actually been built.",
                            },
                        ],
                    },
                ],
            },
        },
    },
};
