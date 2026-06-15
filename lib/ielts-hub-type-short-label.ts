/** Compact labels for horizontal question-type badges. */
const SHORT: Record<string, string> = {
  "Summary Completion": "Summary",
  "True / False / Not Given": "TFNG",
  "Matching Information": "Matching info",
  "Note Completion": "Note",
  "Matching Features": "Features",
  "One Choice": "One choice",
  "Yes / No / Not Given": "YN/NG",
  "Sentence Completion": "Sentence",
  "Choose Two": "Choose 2",
  "Matching Headings": "Headings",
  "Table Completion": "Table",
  "Note / Form Completion": "Note/Form",
  "Multiple Choice": "MCQ",
  "Matching": "Matching",
  "Plan / Map Labelling": "Map",
  "Task 1": "Task 1",
  "Task 2": "Task 2",
  "Part 1": "P1",
  "Part 2": "P2",
  "Part 3": "P3",
};

export function ieltsHubTypeShortLabel(label: string): string {
  return SHORT[label] ?? label;
}
