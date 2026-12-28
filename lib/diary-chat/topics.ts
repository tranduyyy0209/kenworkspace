import type { TranslationKey } from "@/lib/i18n";

/** Ready-made prompts: pressing a topic puts one of them in the box, to edit or send. */
export const DIARY_CHAT_TOPICS: { labelKey: TranslationKey; prompts: string[] }[] = [
  {
    labelKey: "diaryChatTopicLove",
    prompts: [
      "What I really want from a relationship",
      "Is it better to be single or in love in your twenties?",
      "Someone I liked but never told",
      "You are my partner and you are upset because I forgot our anniversary",
      "Can a long-distance relationship work?",
      "How do you get over someone?",
    ],
  },
  {
    labelKey: "diaryChatTopicWork",
    prompts: [
      "Something at work that is stressing me out",
      "You are my boss and I am asking you for a raise",
      "You are interviewing me for a developer job",
      "Will AI take my job?",
      "Working from home or at the office?",
      "The job I would do if money did not matter",
    ],
  },
  {
    labelKey: "diaryChatTopicMoney",
    prompts: [
      "How I spend my money and what I regret buying",
      "Save for the future or enjoy life now?",
      "What I would do with a million dollars",
      "A friend wants to borrow a lot of money from me",
    ],
  },
  {
    labelKey: "diaryChatTopicFriends",
    prompts: [
      "A friend I have lost touch with",
      "How I get on with my family",
      "Something my parents and I do not agree on",
      "You are an old friend I have not seen for five years",
    ],
  },
  {
    labelKey: "diaryChatTopicFun",
    prompts: [
      "The football match I will never forget",
      "A game or film I cannot stop thinking about",
      "The best trip I have ever had",
      "Convince me to change my favourite football team",
    ],
  },
  {
    labelKey: "diaryChatTopicLife",
    prompts: [
      "The best and worst part of my day",
      "A habit I want to change",
      "Where I want to be in five years",
      "Something I have changed my mind about",
      "What I would tell myself five years ago",
    ],
  },
];

/** A prompt of this topic (or of any), never the one shown now. */
export function pickChatPrompt(topicIndex: number | null, current: string): string {
  const all =
    topicIndex === null
      ? DIARY_CHAT_TOPICS.flatMap((x) => x.prompts)
      : (DIARY_CHAT_TOPICS[topicIndex]?.prompts ?? []);
  const other = all.filter((p) => p !== current);
  return other[Math.floor(Math.random() * other.length)] ?? current;
}
