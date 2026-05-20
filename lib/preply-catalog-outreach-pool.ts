/**
 * Preply catalog cold outreach — student initiates on search results.
 *
 * Tone: formal and polite, not brochure AI. No availability/timezone lines.
 * No semicolon, colon, or hyphen in prose. Some pool lines include one light typo.
 */

import type { Subject } from "@/lib/preply-chat-scenario";
import {
  maybeApplyCatalogHumanTypo,
  sanitizeCatalogOutreachCopy,
} from "@/lib/dolphin/preply-hello-composer-shared";

const pick = <T,>(arr: readonly T[]): T =>
  arr[Math.floor(Math.random() * arr.length)]!;

const pickN = <T,>(arr: readonly T[], n: number): T[] => {
  const copy = [...arr];
  const out: T[] = [];
  for (let i = 0; i < n && copy.length > 0; i++) {
    const j = Math.floor(Math.random() * copy.length);
    out.push(copy[j]!);
    copy.splice(j, 1);
  }
  return out;
};

const OPENINGS: readonly string[] = [
  "Hello,",
  "Hi,",
  "Dear tutor,",
  "Good afternoon,",
  "Hi there,",
];

const CLOSINGS: readonly string[] = [
  "Would you be available for a trial lesson this week?",
  "Please let me know if you have trial availability.",
  "I would be glad to book a short trial before regular lessons.",
  "May I ask whether a 25 minute trial would be possible?",
  "I look forward to hearing whether an introductory lesson would work for you.",
];

const LEVEL_GENERIC: readonly string[] = [
  "I am at an early level and still building confidence.",
  "I would describe myself as lower intermediate, though my results vary week to week.",
  "I am not a complete beginner, but I need more structure in my study.",
  "I studied some time ago and I am returning after a break.",
];

const GOAL_GENERIC: readonly string[] = [
  "I would like steady progress with practice between lessons.",
  "I need to address specific weak points before an upcoming deadline.",
  "I am looking for clear written feedback after each session.",
  "I learn best when explanation is followed by guided practice.",
];

const CATALOG_FULL_GENERIC: readonly string[] = [
  "Hello, I am looking for a tutor for regular lessons. I am lower intermediate and I lose momentum without weekly structure. Please tell me if a trial lesson would be possible.",
  "Hi, I am writing before I book because I would like to confirm your availability. I am still at beginner level but I am motivated to study consistently. Would a short trial lesson be possible this week?",
  "Dear tutor, I need help with steady weekly study rather than a one off session. On tests I appear intermediate, but I struggle when questions combine several steps. I would appreciate trial availability if you have it.",
  "Hello, I am an adult learner resuming study after a long pause. I would like a clear sense of my level and practical tasks I can complete between classes. May I book a trial lesson?",
  "Hi, I am self studying and I have reached a point where I need guidance. I believe I am early intermediate, but timed exercises show gaps I cannot fix alone. Are you free for a trial?",
  "Hello, I plan to take regular lessons this month and I wanted to ask about your schedule first. I am between beginner and intermediate and I prefer exercises with short explanations rather than long lectures. I am open to starting with a trial.",
  "Hi there, I am not certain my current level matches your typical student, so I preferred to ask in writing. I complete homework irregularly and I would like help staying on track. Could we begin with a trial lesson?",
  "Dear tutor, I need lessons in clear formal English. I am lower intermediate and my main difficulty is applying material under time pressure. Please advise on trial times.",
  "Hello, I have an exam in roughly two months and I need structured support. I am not a beginner, but several topics remain weak. A short trial would help me understand how you teach.",
  "Hi, I prefer learning through examples and practice rather than theory alone. I would call my level beginner to intermediate and I am seeking regular lessons. I would welcome a trial first.",
];

const LEVEL_BY_SUBJECT: Record<Subject, readonly string[]> = {
  english_general: [
    "I am around B1 in speaking, but my grammar becomes unreliable when I am nervous.",
    "I understand much of what I read and hear, yet I still hesitate in live conversation.",
  ],
  english_exam: [
    "I am preparing for IELTS and my writing score is lower than my listening.",
    "I need timed exam practice and detailed feedback on recurring mistakes.",
  ],
  vietnamese: [
    "I am a beginner with tones and basic phrases and I am still slow in real conversation.",
    "I can handle short daily situations, but longer sentences and fast listening are difficult.",
  ],
  math: [
    "I am studying algebra and word problems are more difficult for me than symbolic work.",
    "I understand introductory calculus, but I lose marks on multi step questions.",
  ],
  biology: [
    "I am in introductory biology and genetics and cell processes are my priority topics.",
    "I can memorize terminology, but I find it hard to connect ideas across chapters.",
  ],
  chemistry: [
    "I am weak on stoichiometry and balancing more complex equations.",
    "Reasoning through laboratory style questions is harder for me than recalling definitions.",
  ],
  physics: [
    "My focus is mechanics, especially free body diagrams and friction problems.",
    "My mathematics is somewhat rusty, which slows me when several formulas are required.",
  ],
  history: [
    "I know the factual material, but my essay and source analysis grades remain low.",
    "I need help building a clear argument under examination time limits.",
  ],
  literature: [
    "I can summarize texts, but deeper analysis and essay structure need improvement.",
    "Poetry questions are particularly difficult and I often misread what is being asked.",
  ],
  computer_science: [
    "I am comfortable with basic syntax and loops, but functions and debugging remain difficult.",
    "I am largely self taught and I am uncertain with data structures and structured problem solving.",
  ],
  economics: [
    "I confuse shifts of curves with movement along a curve in microeconomics.",
    "I understand concepts in class, but the quantitative parts of problem sets slow me down.",
  ],
  accounting: [
    "Journal entries and debit credit rules are not yet automatic for me.",
    "I struggle to complete a trial balance without repeated errors on the first attempt.",
  ],
  geography: [
    "Physical topics are sometimes clear, but human geography case studies blur together.",
    "I need to improve map skills and written explanations of processes.",
  ],
  art_music: [
    "I am an adult beginner returning after several years away and I prefer steady progress without examination pressure.",
    "I would value constructive feedback on technique more than extended theory at this stage.",
  ],
};

const GOAL_BY_SUBJECT: Record<Subject, readonly string[]> = {
  english_general: [
    "My aim is to speak more naturally in professional meetings.",
    "I would like to reduce long pauses when I speak in English.",
  ],
  english_exam: [
    "I need a realistic weekly plan with writing and speaking practice.",
    "I am working toward a higher band within the next two months.",
  ],
  vietnamese: [
    "I am learning for family visits and practical daily conversation.",
    "Listening practice is my highest priority at the moment.",
  ],
  math: [
    "I have an examination soon and I need a reliable method, not only answers.",
    "I wish to correct recurring errors before they become habits.",
  ],
  biology: [
    "My examination includes multiple choice and short written answers on processes.",
    "I need to explain lecture material in my own words under time pressure.",
  ],
  chemistry: [
    "Examination preparation with mixed calculations and concepts is my priority.",
    "I want to perform mole conversions confidently without guessing units.",
  ],
  physics: [
    "I need examination style problems with a clear sequence of setup steps.",
    "I want to understand when each formula applies, rather than memorizing blindly.",
  ],
  history: [
    "Essay structure and thesis quality matter more than additional memorization.",
    "I require practice with document based questions for my syllabus.",
  ],
  literature: [
    "I am working on comparative essays and more precise analytical paragraphs.",
    "I need to read examination prompts carefully and answer them directly.",
  ],
  computer_science: [
    "I am preparing for coursework that requires functions, simple data structures, and careful debugging.",
    "I would like to learn by completing small programs with guidance on design and testing.",
  ],
  economics: [
    "I need to connect theory, graphs, and short written explanations for examinations.",
    "I am refreshing intermediate micro topics for my programme.",
  ],
  accounting: [
    "I need clarity on bookkeeping for a small business, not only textbook drills.",
    "I would like guidance on whether to emphasize financial or managerial topics first.",
  ],
  geography: [
    "Case studies and data response questions are where I lose the most marks.",
    "Geography terminology in English is dense for me as a non native speaker.",
  ],
  art_music: [
    "I would like a practice routine I can follow between lessons.",
    "Focused feedback on a small number of pieces would help me most.",
  ],
};

const CATALOG_FULL_BY_SUBJECT: Record<Subject, readonly string[]> = {
  english_general: [
    "Hello, I am looking for a tutor in general English. My reading is stronger than my speaking, and I become hesitant in meetings at work. I can study between lessons. Would a trial lesson be possible?",
    "Hi, I need support to speak more naturally in professional contexts. I am lower intermediate and listening is acceptable, but my rhythm in conversation is uneven. Please advise on trial availability.",
  ],
  english_exam: [
    "Dear tutor, I am preparing for IELTS and I require structured preparation. My estimated level is between 5.5 and 6.0 and writing and speaking are behind listening. I would appreciate a trial lesson to discuss a study plan.",
    "Hello, I am retaking IELTS and I need timed practice with direct feedback on essays. Part 2 timing in speaking is a particular weakness. May I book a short trial?",
  ],
  vietnamese: [
    "Hello, I am learning Vietnamese for family visits. I am a beginner with tones and I need patient speaking practice. Please tell me whether a trial lesson would be available.",
    "Hi, I can manage basic phrases, but listening at natural speed is too fast. I would prefer conversation focused lessons. Could we schedule a trial this week?",
  ],
  math: [
    "Hello, I need support in mathematics, particularly algebra word problems and examination style questions. I am at secondary school level and I lose marks on multi step work. Would a trial lesson be possible?",
    "Dear tutor, I am studying introductory calculus and I understand the ideas but I make errors in setup and checking. I would like strategy rather than answers alone. A short trial would help me decide whether to continue.",
  ],
  biology: [
    "Hello, I am in introductory biology. Genetics and cell processes are more difficult for me than memorizing terms. I have an examination in a few weeks. May I request a trial lesson?",
    "Hi, I struggle to connect lecture topics into answers I can explain clearly. I am not a beginner, but several gaps remain. I would like regular lessons following a trial if your approach suits me.",
  ],
  chemistry: [
    "Dear tutor, I need help in chemistry, especially stoichiometry and balancing equations. I am at introductory university level and I study between classes. Please advise on trial availability.",
    "Hello, unit conversions and reasoning in laboratory style questions are weak areas for me. I do not wish to rely on memorization alone. Would a 25 minute trial be appropriate?",
  ],
  physics: [
    "Hello, my focus is mechanics, including free body diagrams and friction. My mathematics is somewhat rusty, which slows my work. I would welcome a trial lesson.",
    "Hi, I am preparing for physics examinations and I need clear steps for each question type. Concepts are clear until several formulas must be combined. Regular lessons after a trial would be my preference.",
  ],
  history: [
    "Dear tutor, I require help with history essays and source analysis rather than additional lists of facts. My essay scores remain low despite factual knowledge. May I book a trial?",
    "Hello, thesis statements and structured argument are my weak points for a twentieth century syllabus. I can draft work between lessons. A short trial would help us agree on approach.",
  ],
  literature: [
    "Hello, I need support with literature essays, especially analysis beyond summary. I study both prose and poetry. Please tell me if a trial lesson is available.",
    "Hi, English is not my first language and I often miss subtle themes in texts. I would like practice with essay structure. Regular lessons after a trial would be ideal if we agree on focus.",
  ],
  computer_science: [
    "Hello, I am looking for a tutor in computer science. I am studying introductory programing in Python and I understand loops and basic syntax, but I strugle with functions, debugging and organizing slightly larger excercises. Would you be availble for a trial lesson?",
    "Dear tutor, I am largely self taught and I need stronger fundamentals before interview style problems. Recursion and basic data structures are weak areas for me. May I book a short trial?",
    "Hi, I can write small programs, but I find errors difficult to trace and logic easy to break. I would prefer hands on practice with brief explanation. Please let me know about trial availability.",
  ],
  economics: [
    "Hello, I need tutoring in economics with emphasis on graphs and applied examples. Microeconomics is my focus and I still confuse curve shifts with movement along a curve. I have an examination in approximately six weeks. Is a trial slot available?",
    "Dear tutor, I am preparing in a macro style syllabus and shifts and movements along curves remain confusing. I would like weekly structure. I would be glad to begin with a trial.",
  ],
  accounting: [
    "Hello, I am in introductory accounting and debit and credit entries are not yet automatic. My trial balance often requires several attempts. I need patient explanation and practice. May I request a trial?",
    "Hi, my practical goal is bookkeeping for a small business, not only textbook exercises. Categorizing transactions in spreadsheets is slow for me. Would a short trial be possible?",
  ],
  geography: [
    "Dear tutor, I need help with geography case studies and data response questions. Physical geography is sometimes clear, but human geography details are hard to retain. I am preparing for a GCSE style examination. Trial availability?",
    "Hello, contour maps and written explanations of processes are weak areas. I learn well from clear sequential steps. Please advise on a trial lesson.",
  ],
  art_music: [
    "Hello, I am returning to piano as an adult after a long break. My goals are steady improvement rather than examination entry. I would value feedback on technique between lessons. May I book a trial?",
    "Hi, I play guitar without formal theory training and I would like structured lessons combining playing and fundamentals. I would appreciate a 25 minute trial if available.",
  ],
};

const COMPOSED_RATE = 0.32;

function composeCatalogOutreach(subject: Subject): string {
  const parts: string[] = [pick(OPENINGS)];
  parts.push(...pickN([...LEVEL_BY_SUBJECT[subject], ...GOAL_BY_SUBJECT[subject]], 2));
  parts.push(pick(CLOSINGS));
  return parts.join(" ");
}

function pickRawCatalogOutreach(subject: Subject): string {
  if (Math.random() < COMPOSED_RATE) {
    return composeCatalogOutreach(subject);
  }
  if (Math.random() < 0.55) {
    return pick(CATALOG_FULL_BY_SUBJECT[subject]);
  }
  return pick(CATALOG_FULL_GENERIC);
}

/** One cold catalog DM for this subject (formal student → tutor, then sanitized). */
export function pickCatalogOutreachMessage(subject: Subject): string {
  const raw = pickRawCatalogOutreach(subject);
  const cleaned = sanitizeCatalogOutreachCopy(raw);
  return maybeApplyCatalogHumanTypo(cleaned);
}

/** Stable example (computer science, formal, light typos, no schedule line). */
export const CATALOG_OUTREACH_EXAMPLE_COMPUTER_SCIENCE =
  CATALOG_FULL_BY_SUBJECT.computer_science[0]!;
