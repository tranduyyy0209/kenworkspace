import type { NotesNode } from "./listening-notes-schema";

export const cam19Test1Part1Sections: Array<{
    title: string;
    nodes: NotesNode[];
}> = [
    {
        title: "Hinchingbrooke Country Park",
        nodes: [],
    },
    {
        title: "The park",
        nodes: [
            {
                type: "row",
                parts: [
                    { type: "text", text: "Area: ", boldLabel: true },
                    { type: "blank", qNum: 1 },
                    { type: "text", text: " hectares" },
                ],
            },
            {
                type: "row",
                parts: [
                    {
                        type: "text",
                        text: "Habitats: wetland, grassland and woodland",
                    },
                ],
            },
            {
                type: "row",
                parts: [
                    {
                        type: "text",
                        text: "Wetland: lakes, ponds and a ",
                    },
                    { type: "blank", qNum: 2 },
                ],
            },
            {
                type: "row",
                parts: [
                    {
                        type: "text",
                        text: "Wildlife includes birds, insects and animals",
                    },
                ],
            },
        ],
    },
    {
        title: "Subjects studied in educational visits include",
        nodes: [
            {
                type: "row",
                parts: [
                    { type: "text", text: "Science: ", boldLabel: true },
                    { type: "text", text: "Children look at " },
                    { type: "blank", qNum: 3 },
                    { type: "text", text: " about plants, etc." },
                ],
            },
            {
                type: "row",
                parts: [
                    { type: "text", text: "Geography: ", boldLabel: true },
                    { type: "text", text: "includes learning to use a " },
                    { type: "blank", qNum: 4 },
                    { type: "text", text: " and compass" },
                ],
            },
            {
                type: "row",
                parts: [
                    { type: "text", text: "History: ", boldLabel: true },
                    { type: "text", text: "changes in land use" },
                ],
            },
            {
                type: "row",
                parts: [
                    {
                        type: "text",
                        text: "Leisure and tourism: ",
                        boldLabel: true,
                    },
                    {
                        type: "text",
                        text: "mostly concentrates on the park’s ",
                    },
                    { type: "blank", qNum: 5 },
                ],
            },
            {
                type: "row",
                parts: [
                    { type: "text", text: "Music: ", boldLabel: true },
                    { type: "text", text: "Children make " },
                    { type: "blank", qNum: 6 },
                    {
                        type: "text",
                        text: " with natural materials, and experiment with rhythm and speed.",
                    },
                ],
            },
        ],
    },
    {
        title: "Benefits of outdoor educational visits",
        nodes: [
            {
                type: "row",
                parts: [
                    { type: "text", text: "They give children a feeling of " },
                    { type: "blank", qNum: 7 },
                    { type: "text", text: " that they may not have elsewhere." },
                ],
            },
            {
                type: "row",
                parts: [
                    { type: "text", text: "Children learn new " },
                    { type: "blank", qNum: 8 },
                    { type: "text", text: " and gain self-confidence." },
                ],
            },
        ],
    },
    {
        title: "Practical issues",
        nodes: [
            {
                type: "row",
                parts: [
                    { type: "text", text: "Cost per child: £", boldLabel: true },
                    { type: "blank", qNum: 9 },
                ],
            },
            {
                type: "row",
                parts: [
                    { type: "text", text: "Adults, such as ", boldLabel: true },
                    { type: "blank", qNum: 10 },
                    { type: "text", text: ", free" },
                ],
            },
        ],
    },
];

export const cam19Test1Part4Sections: Array<{
    title: string;
    nodes: NotesNode[];
}> = [
    {
        title: "Céide Fields",
        nodes: [
            {
                type: "row",
                parts: [
                    {
                        type: "text",
                        text: "an important Neolithic archaeological site in the northwest of Ireland",
                    },
                ],
            },
        ],
    },
    {
        title: "Discovery",
        nodes: [
            {
                type: "row",
                parts: [
                    {
                        type: "text",
                        text: "In the 1930s, a local teacher realised that stones beneath the bog surface were once ",
                    },
                    { type: "blank", qNum: 31 },
                    { type: "text", text: "." },
                ],
            },
            {
                type: "row",
                parts: [
                    { type: "text", text: "His " },
                    { type: "blank", qNum: 32 },
                    {
                        type: "text",
                        text: " became an archaeologist and undertook an investigation of the site:",
                    },
                ],
            },
            {
                type: "bullet",
                level: 1,
                parts: [
                    {
                        type: "text",
                        text: "– a traditional method used by local people to dig for ",
                    },
                    { type: "blank", qNum: 33 },
                    {
                        type: "text",
                        text: " was used to identify where stones were located",
                    },
                ],
            },
            {
                type: "bullet",
                level: 1,
                parts: [
                    {
                        type: "text",
                        text: "– carbon dating later proved the site was Neolithic.",
                    },
                ],
            },
            {
                type: "row",
                parts: [
                    {
                        type: "text",
                        text: "Items are well preserved in the bog because of a lack of ",
                    },
                    { type: "blank", qNum: 34 },
                    { type: "text", text: "." },
                ],
            },
        ],
    },
    {
        title: "Neolithic farmers",
        nodes: [
            {
                type: "row",
                parts: [
                    { type: "text", text: "Houses were " },
                    { type: "blank", qNum: 35 },
                    { type: "text", text: " in shape and had a hole in the roof." },
                ],
            },
            {
                type: "row",
                parts: [
                    { type: "text", text: "Neolithic innovations include:" },
                ],
            },
            {
                type: "bullet",
                level: 1,
                parts: [{ type: "text", text: "– cooking indoors" }],
            },
            {
                type: "bullet",
                level: 1,
                parts: [
                    {
                        type: "text",
                        text: "– pots used for storage and to make ",
                    },
                    { type: "blank", qNum: 36 },
                    { type: "text", text: "." },
                ],
            },
            {
                type: "row",
                parts: [
                    {
                        type: "text",
                        text: "Each field at Céide was large enough to support a big ",
                    },
                    { type: "blank", qNum: 37 },
                    { type: "text", text: "." },
                ],
            },
            {
                type: "row",
                parts: [
                    {
                        type: "text",
                        text: "The fields were probably used to restrict the grazing of animals – no evidence of structures to house them during ",
                    },
                    { type: "blank", qNum: 38 },
                    { type: "text", text: "." },
                ],
            },
        ],
    },
    {
        title: "Reasons for the decline in farming",
        nodes: [
            {
                type: "row",
                parts: [
                    { type: "text", text: "a decline in " },
                    { type: "blank", qNum: 39 },
                    { type: "text", text: " quality" },
                ],
            },
            {
                type: "row",
                parts: [
                    { type: "text", text: "an increase in " },
                    { type: "blank", qNum: 40 },
                ],
            },
        ],
    },
];
