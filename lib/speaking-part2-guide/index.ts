export type Part2TopicType = "experience" | "people" | "place" | "activity";

export const PART2_TOPIC_TYPES: Part2TopicType[] = [
  "experience",
  "people",
  "place",
  "activity",
];

export type Part2GuideStepId =
  | "beginning"
  | "context"
  | "content"
  | "reason"
  | "conclusion";

export type LocalizedText = { en: string; vi: string };

export type Part2GuideStep = {
  id: Part2GuideStepId;
  order: number;
  label: LocalizedText;
  templates: Record<Part2TopicType, LocalizedText>;
};

export const PART2_TOPIC_TYPE_LABELS: Record<Part2TopicType, LocalizedText> = {
  experience: {
    en: "Experience — trip, event, celebration, success, mistake",
    vi: "Trải nghiệm — chuyến đi, sự kiện, lễ kỷ niệm, thành công, sai lầm",
  },
  people: {
    en: "People — friend, teacher, celebrity",
    vi: "Con người — bạn, thầy cô, người nổi tiếng",
  },
  place: {
    en: "Place / object — city, building, gift, technology",
    vi: "Địa điểm / vật — thành phố, tòa nhà, quà, công nghệ",
  },
  activity: {
    en: "Activity / skill — sport, hobby, learning, volunteering",
    vi: "Hoạt động / kỹ năng — thể thao, sở thích, học, tình nguyện",
  },
};

export const PART2_GUIDE_STEPS: Part2GuideStep[] = [
  {
    id: "beginning",
    order: 0,
    label: { en: "Beginning", vi: "Mở đầu" },
    templates: {
      experience: {
        en: "Today, I'd like to talk about [topic]. Although there are several options, [topic] was the first thing that came to mind.",
        vi: "Today, I'd like to talk about [topic]. Although there are several options, [topic] was the first thing that came to mind.",
      },
      people: {
        en: "Today, I'd like to talk about [topic]. Although there are several options, [topic] was the first thing that came to mind.",
        vi: "Today, I'd like to talk about [topic]. Although there are several options, [topic] was the first thing that came to mind.",
      },
      place: {
        en: "Today, I'd like to talk about [topic]. Although there are several options, [topic] was the first thing that came to mind.",
        vi: "Today, I'd like to talk about [topic]. Although there are several options, [topic] was the first thing that came to mind.",
      },
      activity: {
        en: "Today, I'd like to talk about [topic]. Although there are several options, [topic] was the first thing that came to mind.",
        vi: "Today, I'd like to talk about [topic]. Although there are several options, [topic] was the first thing that came to mind.",
      },
    },
  },
  {
    id: "context",
    order: 1,
    label: { en: "Context — When? Where? Who?", vi: "Bối cảnh — When? Where? Who?" },
    templates: {
      experience: {
        en: "If my memory serves me right, this happened about [time] ago when I was in [place]. There were [people] involved.",
        vi: "If my memory serves me right, this happened about [time] ago when I was in [place]. There were [people] involved.",
      },
      people: {
        en: "If my memory serves me right, I first met [this person] about [time] ago when I was in [place].",
        vi: "If my memory serves me right, I first met [this person] about [time] ago when I was in [place].",
      },
      place: {
        en: "I'd like to talk about [place/object]. It's in [place] / I got it about [time] ago.",
        vi: "I'd like to talk about [place/object]. It's in [place] / I got it about [time] ago.",
      },
      activity: {
        en: "I started [activity] about [time] ago when I was in [place].",
        vi: "I started [activity] about [time] ago when I was in [place].",
      },
    },
  },
  {
    id: "content",
    order: 2,
    label: { en: "Content", vi: "Nội dung" },
    templates: {
      experience: {
        en: "What made it special was [detail]. The whole experience was [adjective] because [reason].",
        vi: "What made it special was [detail]. The whole experience was [adjective] because [reason].",
      },
      people: {
        en: "What makes him/her special is [quality]. He/She [description].",
        vi: "What makes him/her special is [quality]. He/She [description].",
      },
      place: {
        en: "I usually go there / use it to [purpose]. It really helps me [benefit].",
        vi: "I usually go there / use it to [purpose]. It really helps me [benefit].",
      },
      activity: {
        en: "It involves [what you do]. What I find interesting is [detail].",
        vi: "It involves [what you do]. What I find interesting is [detail].",
      },
    },
  },
  {
    id: "reason",
    order: 3,
    label: { en: "Reason / feeling", vi: "Lý do / cảm xúc" },
    templates: {
      experience: {
        en: "I really enjoyed it because [reason]. I felt [feeling].",
        vi: "I really enjoyed it because [reason]. I felt [feeling].",
      },
      people: {
        en: "I admire him/her because [reason]. I feel [feeling] whenever I think about him/her.",
        vi: "I admire him/her because [reason]. I feel [feeling] whenever I think about him/her.",
      },
      place: {
        en: "It means a lot to me because [reason]. I feel [feeling] whenever I'm there / use it.",
        vi: "It means a lot to me because [reason]. I feel [feeling] whenever I'm there / use it.",
      },
      activity: {
        en: "I enjoy it because [reason]. It makes me feel [feeling].",
        vi: "I enjoy it because [reason]. It makes me feel [feeling].",
      },
    },
  },
  {
    id: "conclusion",
    order: 4,
    label: { en: "Conclusion", vi: "Kết luận" },
    templates: {
      experience: {
        en: "Overall, it was a memorable experience and I learned a lot from it.",
        vi: "Overall, it was a memorable experience and I learned a lot from it.",
      },
      people: {
        en: "Overall, I really look up to this person and have learned valuable lessons from them.",
        vi: "Overall, I really look up to this person and have learned valuable lessons from them.",
      },
      place: {
        en: "Overall, it's very important to me and I still appreciate it.",
        vi: "Overall, it's very important to me and I still appreciate it.",
      },
      activity: {
        en: "Overall, it has brought me many benefits and I hope to continue.",
        vi: "Overall, it has brought me many benefits and I hope to continue.",
      },
    },
  },
];

export function pickLocalized(copy: LocalizedText, locale: "en" | "vi"): string {
  return locale === "vi" ? copy.vi : copy.en;
}

export function inferPart2TopicType(questionText: string): Part2TopicType {
  const q = questionText.toLowerCase();
  if (
    /\b(person|people|friend|teacher|family|relative|celebrity|someone|childhood friend|colleague|boss|neighbor)\b/.test(
      q,
    )
  ) {
    return "people";
  }
  if (
    /\b(place|city|country|building|room|house|home|park|museum|shop|gift|object|technology|device|phone|car|book)\b/.test(
      q,
    )
  ) {
    return "place";
  }
  if (
    /\b(activity|sport|hobby|skill|learn|learning|volunteer|game|music|language|subject|course|job|work)\b/.test(
      q,
    )
  ) {
    return "activity";
  }
  return "experience";
}
