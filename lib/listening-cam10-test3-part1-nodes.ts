import type { NotesNode } from "./listening-notes-schema";

/** Cam 10 Listening Test 3 Part 1 — hand-built enrolment form layout. */
export const cam10Test3Part1Nodes: NotesNode[] = [
    {
        type: "paragraph",
        parts: [{ type: "text", text: "Example" }],
    },
    {
        type: "row",
        parts: [
            {
                type: "text",
                text: "Parent or guardian: ",
                boldLabel: true,
            },
            { type: "text", text: "Carol ………. Smith ………." },
        ],
    },
    {
        type: "paragraph",
        parts: [
            { type: "text", text: "Personal Details", boldLabel: true },
        ],
    },
    {
        type: "row",
        parts: [
            { type: "text", text: "Child’s name: ", boldLabel: true },
            { type: "text", text: "Kate" },
        ],
    },
    {
        type: "row",
        parts: [
            { type: "text", text: "Age: ", boldLabel: true },
            { type: "blank", qNum: 1 },
        ],
    },
    {
        type: "row",
        parts: [
            { type: "text", text: "Address: ", boldLabel: true },
            { type: "blank", qNum: 2 },
            { type: "text", text: " Road, Woodside, 4032" },
        ],
    },
    {
        type: "row",
        parts: [
            { type: "text", text: "Phone: ", boldLabel: true },
            { type: "text", text: "3345 9865" },
        ],
    },
    {
        type: "paragraph",
        parts: [
            { type: "text", text: "Childcare Information", boldLabel: true },
        ],
    },
    {
        type: "row",
        parts: [
            {
                type: "text",
                text: "Days enrolled for: ",
                boldLabel: true,
            },
            { type: "text", text: "Monday and " },
            { type: "blank", qNum: 3 },
        ],
    },
    {
        type: "row",
        parts: [
            { type: "text", text: "Start time: ", boldLabel: true },
            { type: "blank", qNum: 4 },
            { type: "text", text: " am" },
        ],
    },
    {
        type: "row",
        parts: [
            { type: "text", text: "Childcare group: ", boldLabel: true },
            { type: "text", text: "the " },
            { type: "blank", qNum: 5 },
            { type: "text", text: " group" },
        ],
    },
    {
        type: "row",
        parts: [
            {
                type: "text",
                text: "Which meal/s are required each day? ",
                boldLabel: true,
            },
            { type: "blank", qNum: 6 },
        ],
    },
    {
        type: "row",
        parts: [
            { type: "text", text: "Medical conditions: ", boldLabel: true },
            { type: "text", text: "needs " },
            { type: "blank", qNum: 7 },
        ],
    },
    {
        type: "row",
        parts: [
            {
                type: "text",
                text: "Emergency contact: ",
                boldLabel: true,
            },
            { type: "text", text: "Jenny " },
            { type: "blank", qNum: 8 },
        ],
    },
    {
        type: "row",
        parts: [
            { type: "text", text: "Phone: ", boldLabel: true },
            { type: "text", text: "3346 7523" },
        ],
    },
    {
        type: "row",
        parts: [
            {
                type: "text",
                text: "Relationship to child: ",
                boldLabel: true,
            },
            { type: "blank", qNum: 9 },
        ],
    },
    {
        type: "paragraph",
        parts: [{ type: "text", text: "Fees", boldLabel: true }],
    },
    {
        type: "row",
        parts: [
            { type: "text", text: "Will pay each " },
            { type: "blank", qNum: 10 },
        ],
    },
];
