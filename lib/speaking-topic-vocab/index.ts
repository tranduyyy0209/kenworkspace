import type { SpeakingPart } from "@/lib/ielts-speaking-feedback";
import type { LocalizedText } from "@/lib/speaking-part2-guide";
import { pickLocalized } from "@/lib/speaking-part2-guide";

export type ReferenceVocabWord = {
  word: string;
  note?: LocalizedText;
};

export type SpeakingTopicCategory = {
  id: string;
  label: LocalizedText;
  /** Lowercase substrings matched against normalized question text. */
  keywords: string[];
  /** Legacy flat list — used when ideas/reasons omitted. */
  words: ReferenceVocabWord[];
  ideas?: ReferenceVocabWord[];
  reasons?: ReferenceVocabWord[];
};

export const SPEAKING_TOPIC_CATEGORIES: SpeakingTopicCategory[] = [
  {
    id: "weekend_free_time",
    label: { en: "Weekends & free time", vi: "Cuối tuần & thời gian rảnh" },
    keywords: [
      "weekend",
      "free time",
      "spare time",
      "holiday",
      "day off",
      "relax",
    ],
    words: [
      { word: "sleep in", note: { en: "wake up late", vi: "dậy muộn" } },
      { word: "unwind", note: { en: "relax after stress", vi: "thư giãn" } },
      { word: "catch up with", note: { en: "meet friends you missed", vi: "gặp bạn bè" } },
      { word: "recharge my batteries", note: { en: "rest and recover", vi: "nạp lại năng lượng" } },
      { word: "hang out", note: { en: "spend casual time", vi: "đi chơi" } },
      { word: "take it easy", note: { en: "do nothing stressful", vi: "nghỉ ngơi nhẹ" } },
      { word: "work-life balance", note: { en: "time for life outside work", vi: "cân bằng cuộc sống" } },
      { word: "precious", note: { en: "very valuable (time)", vi: "quý giá" } },
    ],
  },
  {
    id: "music",
    label: { en: "Music", vi: "Âm nhạc" },
    keywords: [
      "music",
      "musical",
      "instrument",
      "song",
      "concert",
      "band",
      "playlist",
    ],
    words: [
      { word: "upbeat", note: { en: "energetic, happy", vi: "sôi động, vui" } },
      { word: "soothing", note: { en: "calming", vi: "dịu, êm" } },
      { word: "lyrics", note: { en: "words of a song", vi: "lời bài hát" } },
      { word: "melody", note: { en: "main tune", vi: "giai điệu" } },
      { word: "genre", note: { en: "type of music", vi: "thể loại" } },
      { word: "catchy", note: { en: "easy to remember", vi: "dễ nhớ, bắt tai" } },
      { word: "live performance", note: { en: "concert on stage", vi: "biểu diễn trực tiếp" } },
      { word: "background music", note: { en: "soft music while working", vi: "nhạc nền" } },
    ],
  },
  {
    id: "work_study",
    label: { en: "Work & study", vi: "Công việc & học tập" },
    keywords: [
      "work",
      "job",
      "career",
      "study",
      "student",
      "university",
      "college",
      "office",
      "employ",
    ],
    words: [
      { word: "deadline", note: { en: "last day to finish", vi: "hạn chót" } },
      { word: "colleague", note: { en: "person you work with", vi: "đồng nghiệp" },
      },
      { word: "demanding", note: { en: "needs a lot of effort", vi: "đòi hỏi cao" } },
      { word: "fulfilling", note: { en: "gives satisfaction", vi: "thỏa mãn" } },
      { word: "major", note: { en: "main subject at uni", vi: "chuyên ngành" } },
      { word: "assignment", note: { en: "school/work task", vi: "bài tập" } },
      { word: "workload", note: { en: "amount of work", vi: "khối lượng công việc" } },
      { word: "promising career", note: { en: "good future prospects", vi: "sự nghiệp triển vọng" } },
    ],
  },
  {
    id: "hometown",
    label: { en: "Hometown & neighbourhood", vi: "Quê hương & khu vực sống" },
    keywords: [
      "hometown",
      "home town",
      "neighbourhood",
      "neighborhood",
      "where you live",
      "your area",
      "local area",
    ],
    words: [
      { word: "peaceful", note: { en: "quiet and calm", vi: "yên bình" } },
      { word: "convenient", note: { en: "easy to get things", vi: "tiện lợi" } },
      { word: "within walking distance", note: { en: "close enough to walk", vi: "đi bộ tới được" } },
      { word: "amenities", note: { en: "shops, parks, services", vi: "tiện ích" } },
      { word: "close-knit community", note: { en: "people know each other", vi: "cộng đồng gắn kết" } },
      { word: "grew up", note: { en: "spent childhood", vi: "lớn lên" } },
      { word: "nostalgic", note: { en: "miss the past", vi: "hoài niệm" } },
      { word: "urban", note: { en: "city-like", vi: "đô thị" } },
    ],
  },
  {
    id: "travel",
    label: { en: "Travel & trips", vi: "Du lịch & chuyến đi" },
    keywords: [
      "travel",
      "trip",
      "journey",
      "vacation",
      "holiday abroad",
      "tourist",
      "visit",
    ],
    words: [
      { word: "memorable", note: { en: "hard to forget", vi: "đáng nhớ" } },
      { word: "scenery", note: { en: "natural views", vi: "phong cảnh" } },
      { word: "itinerary", note: { en: "plan of places", vi: "lịch trình" } },
      { word: "local cuisine", note: { en: "food of the region", vi: "ẩm thực địa phương" } },
      { word: "broaden my horizons", note: { en: "learn new things", vi: "mở rộng tầm nhìn" } },
      { word: "off the beaten track", note: { en: "not touristy", vi: "ít người biết" } },
      { word: "souvenir", note: { en: "gift from a trip", vi: "quà lưu niệm" } },
      { word: "recharge", note: { en: "rest on holiday", vi: "nghỉ ngơi" } },
    ],
  },
  {
    id: "food",
    label: { en: "Food & cooking", vi: "Đồ ăn & nấu ăn" },
    keywords: [
      "food",
      "cook",
      "cooking",
      "meal",
      "restaurant",
      "dish",
      "cuisine",
      "eat",
      "dinner",
      "breakfast",
    ],
    words: [
      { word: "nutritious", note: { en: "healthy, good for body", vi: "bổ dưỡng" } },
      { word: "appetizing", note: { en: "looks/smells good", vi: "ngon miệng" } },
      { word: "homemade", note: { en: "made at home", vi: "tự nấu" } },
      { word: "takeaway", note: { en: "food to bring home", vi: "mua mang về" } },
      { word: "a sweet tooth", note: { en: "love sweet food", vi: "hảo ngọt" } },
      { word: "speciality", note: { en: "famous local dish", vi: "đặc sản" } },
      { word: "diet", note: { en: "usual food you eat", vi: "chế độ ăn" } },
      { word: "grab a bite", note: { en: "eat something quick", vi: "ăn nhanh" } },
    ],
  },
  {
    id: "fruit",
    label: { en: "Fruit", vi: "Trái cây" },
    keywords: [
      "fruit",
      "favourite fruit",
      "favorite fruit",
      "apple",
      "mango",
      "watermelon",
      "banana",
    ],
    words: [],
    ideas: [
      { word: "mango" },
      { word: "watermelon" },
      { word: "banana" },
      { word: "orange" },
      { word: "grapes" },
    ],
    reasons: [
      { word: "sweet", note: { en: "tastes good", vi: "ngọt" } },
      { word: "juicy", note: { en: "full of juice", vi: "mọng nước" } },
      { word: "refreshing", note: { en: "cool and fresh", vi: "sảng khoái" } },
      { word: "easy to buy", note: { en: "sold everywhere", vi: "dễ mua" } },
      { word: "healthy", note: { en: "good for your body", vi: "tốt cho sức khỏe" } },
      { word: "cheap", note: { en: "not expensive", vi: "rẻ" } },
    ],
  },
  {
    id: "sport",
    label: { en: "Sport & exercise", vi: "Thể thao & vận động" },
    keywords: [
      "sport",
      "exercise",
      "gym",
      "fitness",
      "workout",
      "team",
      "athlet",
    ],
    words: [
      { word: "keep fit", note: { en: "stay healthy", vi: "giữ dáng" } },
      { word: "energetic", note: { en: "full of energy", vi: "tràn đầy năng lượng" } },
      { word: "team spirit", note: { en: "cooperation in a team", vi: "tinh thần đồng đội" } },
      { word: "competitive", note: { en: "likes winning", vi: " thích cạnh tranh" } },
      { word: "warm up", note: { en: "prepare body before sport", vi: "khởi động" } },
      { word: "stamina", note: { en: "energy for long effort", vi: "sức bền" } },
      { word: "relieve stress", note: { en: "reduce pressure", vi: "giảm stress" } },
      { word: "on a regular basis", note: { en: "often, routinely", vi: "thường xuyên" } },
    ],
  },
  {
    id: "technology",
    label: { en: "Technology", vi: "Công nghệ" },
    keywords: [
      "technology",
      "computer",
      "phone",
      "internet",
      "social media",
      "app",
      "device",
      "online",
    ],
    words: [
      { word: "user-friendly", note: { en: "easy to use", vi: "dễ dùng" } },
      { word: "efficient", note: { en: "saves time", vi: "hiệu quả" } },
      { word: "addictive", note: { en: "hard to stop using", vi: "gây nghiện" } },
      { word: "cutting-edge", note: { en: "very modern", vi: "hiện đại" } },
      { word: "stay connected", note: { en: "keep in touch online", vi: "giữ liên lạc" } },
      { word: "digital detox", note: { en: "time away from screens", vi: "cai nghiện mạng" } },
      { word: "distraction", note: { en: "takes attention away", vi: "gây xao nhãng" } },
      { word: "reliable", note: { en: "works well", vi: "đáng tin" } },
    ],
  },
  {
    id: "people",
    label: { en: "People & relationships", vi: "Con người & quan hệ" },
    keywords: [
      "friend",
      "family",
      "person",
      "people",
      "teacher",
      "celebrity",
      "someone you",
      "childhood",
      "colleague",
      "neighbor",
      "neighbour",
    ],
    words: [
      { word: "supportive", note: { en: "helps you", vi: "hay giúp đỡ" } },
      { word: "reliable", note: { en: "you can trust", vi: "đáng tin cậy" } },
      { word: "look up to", note: { en: "admire", vi: "ngưỡng mộ" } },
      { word: "get along with", note: { en: "have a good relationship", vi: "hòa hợp" } },
      { word: "role model", note: { en: "person to copy", vi: "hình mẫu" } },
      { word: "sense of humour", note: { en: "funny personality", vi: "hài hước" } },
      { word: "down-to-earth", note: { en: "practical, not arrogant", vi: "giản dị" } },
      { word: "inspiring", note: { en: "motivates you", vi: "truyền cảm hứng" } },
    ],
  },
  {
    id: "skills_jobs",
    label: { en: "Skills, jobs & salary", vi: "Kỹ năng, nghề & lương" },
    keywords: [
      "skill",
      "ability",
      "salary",
      "wages",
      "job",
      "profession",
      "talent",
      "learn at school",
    ],
    words: [
      { word: "practical skill", note: { en: "useful in real life", vi: "kỹ năng thực tế" } },
      { word: "soft skills", note: { en: "communication, teamwork", vi: "kỹ năng mềm" } },
      { word: "in demand", note: { en: "many employers want", vi: " được săn đón" } },
      { word: "earn a living", note: { en: "make money to live", vi: "kiếm sống" } },
      { word: "job satisfaction", note: { en: "enjoy your work", vi: "hài lòng công việc" } },
      { word: "well-paid", note: { en: "good salary", vi: "lương cao" } },
      { word: "lifelong learning", note: { en: "keep learning always", vi: "học suốt đời" } },
      { word: "pick up", note: { en: "learn informally", vi: "học được (tự nhiên)" } },
    ],
  },
  {
    id: "places_objects",
    label: { en: "Places & objects", vi: "Địa điểm & đồ vật" },
    keywords: [
      "place",
      "building",
      "city",
      "room",
      "gift",
      "object",
      "park",
      "museum",
      "shop",
      "café",
      "cafe",
    ],
    words: [
      { word: "spacious", note: { en: "large inside", vi: "rộng rãi" } },
      { word: "cozy", note: { en: "warm and comfortable", vi: "ấm cúng" } },
      { word: "convenient location", note: { en: "easy to reach", vi: "vị trí thuận tiện" } },
      { word: "atmosphere", note: { en: "feeling of a place", vi: "không khí" } },
      { word: "practical", note: { en: "useful in daily life", vi: "tiện dụng" } },
      { word: "sentimental value", note: { en: "emotional importance", vi: "giá trị tinh thần" } },
      { word: "hang out", note: { en: "spend time there", vi: "tụ tập" } },
      { word: "a stone's throw away", note: { en: "very near", vi: "rất gần" } },
    ],
  },
  {
    id: "society",
    label: { en: "Society & future", vi: "Xã hội & tương lai" },
    keywords: [
      "society",
      "future",
      "important in",
      "children should",
      "everyone",
      "government",
      "environment",
      "technology change",
    ],
    words: [
      { word: "in my opinion", note: { en: "I think", vi: "theo tôi" } },
      { word: "on the one hand", note: { en: "first point", vi: "một mặt" } },
      { word: "on the other hand", note: { en: "opposite point", vi: "mặt khác" } },
      { word: "a double-edged sword", note: { en: "good and bad", vi: "con dao hai lưỡi" } },
      { word: "long-term", note: { en: "far in the future", vi: "dài hạn" } },
      { word: "play a vital role", note: { en: "very important", vi: "đóng vai trò quan trọng" } },
      { word: "trend", note: { en: "general direction of change", vi: "xu hướng" } },
      { word: "sustainable", note: { en: "good for the future", vi: "bền vững" } },
    ],
  },
  {
    id: "general",
    label: { en: "General speaking", vi: "Nói chung" },
    keywords: [],
    words: [
      { word: "to be honest", note: { en: "speak frankly", vi: "thật ra" } },
      { word: "actually", note: { en: "in fact", vi: "thực ra" } },
      { word: "I suppose", note: { en: "I think (soft)", vi: "tôi nghĩ" } },
      { word: "it depends", note: { en: "not always the same", vi: "tùy" } },
      { word: "for instance", note: { en: "for example", vi: "ví dụ" } },
      { word: "generally speaking", note: { en: "usually", vi: "nói chung" } },
      { word: "I tend to", note: { en: "I usually", vi: "tôi thường" } },
      { word: "fairly", note: { en: "quite (moderate)", vi: "khá" } },
    ],
  },
];

export type InferredTopicVocab = {
  categoryId: string;
  topicLabel: string;
  ideas: ReferenceVocabWord[];
  reasons: ReferenceVocabWord[];
  confidence: number;
};

function categoryIdeasReasons(category: SpeakingTopicCategory): {
  ideas: ReferenceVocabWord[];
  reasons: ReferenceVocabWord[];
} {
  if (category.ideas?.length || category.reasons?.length) {
    return {
      ideas: category.ideas ?? [],
      reasons: category.reasons ?? [],
    };
  }
  const mid = Math.max(1, Math.ceil(category.words.length / 2));
  return {
    ideas: category.words.slice(0, mid),
    reasons: category.words.slice(mid),
  };
}

function normalizeQuestionText(text: string): string {
  return text
    .toLowerCase()
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/you should say:/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function part2TopicLine(text: string): string {
  const line = text.split("\n").find((l) => /describe/i.test(l));
  return line ?? text.split("\n")[0] ?? text;
}

export function inferSpeakingTopicVocab(
  questionText: string,
  part: SpeakingPart,
  locale: "en" | "vi",
): InferredTopicVocab {
  const focus =
    part === "2" ? normalizeQuestionText(part2TopicLine(questionText)) : normalizeQuestionText(questionText);

  let best = SPEAKING_TOPIC_CATEGORIES.find((c) => c.id === "general")!;
  let bestScore = 0;

  for (const category of SPEAKING_TOPIC_CATEGORIES) {
    if (category.id === "general") continue;
    let score = 0;
    for (const kw of category.keywords) {
      if (focus.includes(kw)) score += kw.includes(" ") ? 3 : 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = category;
    }
  }

  const confidence = bestScore > 0 ? Math.min(1, bestScore / 6) : 0.15;
  const { ideas, reasons } = categoryIdeasReasons(best);

  return {
    categoryId: best.id,
    topicLabel: pickLocalized(best.label, locale),
    ideas,
    reasons,
    confidence,
  };
}

export function isCustomSpeakingTopicId(topicId: string | undefined): boolean {
  if (!topicId) return false;
  return !topicId.startsWith("cam:");
}

export const TOPIC_VOCAB_CACHE_PREFIX = "ielts-speaking-answer-ideas:v2:";

function normalizeCachedTopicVocab(raw: unknown): InferredTopicVocab | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  if (!Array.isArray(row.ideas) || !Array.isArray(row.reasons)) {
    if (Array.isArray(row.words) && row.words.length > 0) {
      const words = row.words as ReferenceVocabWord[];
      const mid = Math.max(1, Math.ceil(words.length / 2));
      return {
        categoryId: String(row.categoryId ?? "legacy"),
        topicLabel: String(row.topicLabel ?? ""),
        ideas: words.slice(0, mid),
        reasons: words.slice(mid),
        confidence: Number(row.confidence ?? 0.5),
      };
    }
    return null;
  }
  return row as InferredTopicVocab;
}

export function readCachedTopicVocab(questionId: string): InferredTopicVocab | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(`${TOPIC_VOCAB_CACHE_PREFIX}${questionId}`);
    if (!raw) return null;
    return normalizeCachedTopicVocab(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function writeCachedTopicVocab(
  questionId: string,
  vocab: InferredTopicVocab,
): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(
      `${TOPIC_VOCAB_CACHE_PREFIX}${questionId}`,
      JSON.stringify(vocab),
    );
  } catch {
    /* ignore */
  }
}
