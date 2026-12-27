/**
 * Completion blocks whose test data lost its table layout (every cell became a
 * heading), written out row by row in the format of notesBlockFor.
 */
export const NOTES_FIXES: { test: string; from: number; to: number; notes: string }[] = [
  {
    test: "cambridge-13|test-3",
    from: 1,
    to: 8,
    notes: [
      "# THE COCONUT PALM",
      "## trunk",
      "Description: up to 30 metres",
      "Uses: timber for houses and the making of {{1}}",
      "## leaves",
      "Description: up to 6 metres long",
      "Uses: to make brushes",
      "## flowers",
      "Description: at the top of the trunk",
      "Uses: stems provide sap, used as a drink or a source of {{2}}",
      "## fruits",
      "• outer layer",
      "• middle layer (coir fibres): used for {{3}}",
      "• inner layer (shell): a source of {{4}}; (when halved) for {{5}}",
      "• coconut water: a drink; a source of {{6}} for other plants",
      "• coconut flesh: oil and milk for cooking and {{7}}; glycerine (an ingredient in {{8}})",
    ].join("\n"),
  },
];
