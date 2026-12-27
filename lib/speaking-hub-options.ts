// Labels only: the hub uses this in the browser, so no test content here.
export const SPEAKING_PART1_TOPICS = [
  { id: "hometown", label: "Hometown" },
  { id: "work", label: "Work" },
  { id: "study", label: "Study" },
  { id: "food", label: "Food" },
  { id: "technology", label: "Technology" },
  { id: "travel", label: "Travel" },
  { id: "music", label: "Music" },
  { id: "sport", label: "Sport" },
  { id: "family", label: "Family" },
  { id: "weather", label: "Weather" },
  { id: "general", label: "General" },
] as const;

export const SPEAKING_PART2_TYPES = [
  { id: "person", label: "Person" },
  { id: "place", label: "Place" },
  { id: "experience", label: "Experience" },
  { id: "object", label: "Object" },
  { id: "skill", label: "Skill" },
  { id: "activity", label: "Activity" },
] as const;

export const SPEAKING_PART3_TOPICS = [
  { id: "education", label: "Education" },
  { id: "technology", label: "Technology" },
  { id: "environment", label: "Environment" },
  { id: "health", label: "Health" },
  { id: "work", label: "Work" },
  { id: "society", label: "Society" },
  { id: "media", label: "Media" },
] as const;

/** Cross-part topics for “practice by topic” (Band 5–6 learners). */
export const SPEAKING_PRACTICE_TOPICS = [
  { id: "people", label: "People" },
  { id: "places", label: "Places" },
  { id: "experience", label: "Experience" },
  { id: "technology", label: "Technology" },
  { id: "education", label: "Education" },
  { id: "travel", label: "Travel" },
  { id: "food", label: "Food" },
  { id: "work", label: "Work" },
  { id: "health", label: "Health" },
  { id: "environment", label: "Environment" },
] as const;

export type SpeakingPart1TopicId = (typeof SPEAKING_PART1_TOPICS)[number]["id"];
export type SpeakingPart2TypeId = (typeof SPEAKING_PART2_TYPES)[number]["id"];
export type SpeakingPart3TopicId = (typeof SPEAKING_PART3_TOPICS)[number]["id"];
export type SpeakingPracticeTopicId =
  (typeof SPEAKING_PRACTICE_TOPICS)[number]["id"];
