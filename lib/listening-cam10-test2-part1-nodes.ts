import type { NotesNode } from "./listening-notes-schema";

/** Cam 10 Listening Test 2 Part 1 — hand-built layout (no parseNotesSection). */
export const cam10Test2Part1Nodes: NotesNode[] = [
    {
        type: "paragraph",
        parts: [{ type: "text", text: "Example" }],
    },
    {
        type: "paragraph",
        parts: [
            {
                type: "text",
                text: "Travelled to town today: ",
                boldLabel: true,
            },
            { type: "text", text: "by ………. bus ………." },
        ],
    },
    {
        type: "paragraph",
        parts: [
            { type: "text", text: "Name: ", boldLabel: true },
            { type: "text", text: "Luisa " },
            { type: "blank", qNum: 1 },
        ],
    },
    {
        type: "paragraph",
        parts: [
            { type: "text", text: "Address: ", boldLabel: true },
            { type: "blank", qNum: 2 },
            { type: "text", text: " White Stone Rd" },
        ],
    },
    {
        type: "paragraph",
        parts: [
            { type: "text", text: "Area: ", boldLabel: true },
            { type: "text", text: "Bradfield" },
        ],
    },
    {
        type: "paragraph",
        parts: [
            { type: "text", text: "Postcode: ", boldLabel: true },
            { type: "blank", qNum: 3 },
        ],
    },
    {
        type: "paragraph",
        parts: [
            { type: "text", text: "Occupation: ", boldLabel: true },
            { type: "blank", qNum: 4 },
        ],
    },
    {
        type: "paragraph",
        parts: [
            {
                type: "text",
                text: "Reason for visit to town: ",
                boldLabel: true,
            },
            { type: "text", text: "to go to the " },
            { type: "blank", qNum: 5 },
        ],
    },
    {
        type: "paragraph",
        parts: [
            {
                type: "text",
                text: "Suggestions for improvement:",
                boldLabel: true,
            },
        ],
    },
    {
        type: "bullet",
        level: 0,
        parts: [
            { type: "text", text: "better " },
            { type: "blank", qNum: 6 },
            { type: "text", text: " lighting" },
        ],
    },
    {
        type: "bullet",
        level: 0,
        parts: [{ type: "text", text: "have more footpaths" }],
    },
    {
        type: "bullet",
        level: 0,
        parts: [
            { type: "text", text: "more frequent " },
            { type: "blank", qNum: 7 },
        ],
    },
    {
        type: "paragraph",
        parts: [
            {
                type: "text",
                text: "Things that would encourage cycling to work:",
                boldLabel: true,
            },
        ],
    },
    {
        type: "bullet",
        level: 0,
        parts: [
            { type: "text", text: "having " },
            { type: "blank", qNum: 8 },
            { type: "text", text: " parking places for bicycles" },
        ],
    },
    {
        type: "bullet",
        level: 0,
        parts: [
            { type: "text", text: "being able to use a " },
            { type: "blank", qNum: 9 },
            { type: "text", text: " at work" },
        ],
    },
    {
        type: "bullet",
        level: 0,
        parts: [
            { type: "text", text: "the opportunity to have cycling " },
            { type: "blank", qNum: 10 },
            { type: "text", text: " on busy roads" },
        ],
    },
];
