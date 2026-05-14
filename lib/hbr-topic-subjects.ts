/**
 * HBR subject hubs (`https://hbr.org/topic/subject/<slug>`).
 * Lives in a tiny module so client components can import labels without pulling
 * in `cheerio` / scrape logic from `hbr-scrape.ts`.
 */

export const HBR_TOPIC_SUBJECT_OPTIONS = [
    { slug: "strategy", label: "Strategy" },
    { slug: "leadership", label: "Leadership" },
    { slug: "generative-ai", label: "Generative AI" },
    { slug: "innovation", label: "Innovation" },
    { slug: "managing-yourself", label: "Managing Yourself" },
    { slug: "managing-people", label: "Managing People" },
    { slug: "technology-and-analytics", label: "Technology and Analytics" },
    { slug: "marketing", label: "Marketing" },
    { slug: "finance-and-investing", label: "Finance and Investing" },
    { slug: "entrepreneurship", label: "Entrepreneurship" },
    { slug: "organizational-culture", label: "Organizational Culture" },
    {
        slug: "decision-making-and-problem-solving",
        label: "Decision Making and Problem Solving",
    },
    { slug: "sales-and-marketing", label: "Sales and Marketing" },
    {
        slug: "ai-and-machine-learning",
        label: "AI and Machine Learning",
    },
    { slug: "economics", label: "Economics" },
    { slug: "global-health", label: "Global Health" },
    { slug: "mission-statements", label: "Mission Statements" },
] as const;

export type HbrTopicSubjectOption = (typeof HBR_TOPIC_SUBJECT_OPTIONS)[number];

/** Slugs merged into Latest + Topics when no single subject is selected */
export const HBR_MERGED_TOPIC_SLUGS: readonly string[] =
    HBR_TOPIC_SUBJECT_OPTIONS.map((o) => o.slug);

const HBR_SUBJECT_SLUG_SET = new Set<string>(HBR_MERGED_TOPIC_SLUGS);

export function isValidHbrSubjectSlug(slug: string | null | undefined): boolean {
    if (!slug?.trim()) return false;
    return HBR_SUBJECT_SLUG_SET.has(slug.trim().toLowerCase());
}
