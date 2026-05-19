/**
 * Preply catalog cold outreach — student initiates on search results.
 * Separate from pretrial Messages reply pool (`preply-pretrial-pool.ts`).
 *
 * Pick modes (~38% composed slots, ~34% subject-full, ~28% generic-full):
 *   composed: opening + level/goal lines (subject-aware) + optional schedule + trial close
 *   full: human-written complete messages per subject or generic
 *
 * Combinatorics: thousands+ unique strings per subject when composed paths mix.
 */

import type { Subject } from "@/lib/preply-chat-scenario";
import { sanitizeCatalogOutreachCopy } from "@/lib/dolphin/preply-hello-composer-shared";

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
  "Hi,",
  "Hello,",
  "Hi there,",
  "Hello there,",
  "Hi!",
  "Good afternoon,",
];

const SCHEDULE_LINES: readonly string[] = [
  "I'm mostly free on weeknight evenings (GMT+7)",
  "I can do twice a week, usually after work my time",
  "My schedule is flexible but I prefer evenings Vietnam time",
  "I'm looking at weekday slots, not weekends if possible",
  "I travel sometimes so I might need to reschedule with notice",
  "I could start this week if you have a short trial slot",
];

const CLOSINGS: readonly string[] = [
  "Are you open for a 25-min trial soon?",
  "Would a short intro lesson this week work on your side?",
  "Happy to share what I'm stuck on if that helps you decide",
  "Let me know if you have trial availability",
  "Open to a quick trial to see if we're a good fit",
];

const LEVEL_GENERIC: readonly string[] = [
  "I'm around beginner level and still building confidence",
  "I'd say I'm lower-intermediate but inconsistent week to week",
  "I'm not a total beginner but I still need structure",
  "I'm returning after a break so I'm rusty on fundamentals",
];

const GOAL_GENERIC: readonly string[] = [
  "I want steady progress with homework between lessons",
  "My goal is to fix weak spots before a deadline, not cram overnight",
  "I'm looking for clear feedback and small weekly goals",
  "I learn best when lessons mix explanation with practice",
];

/** Complete cold outreach — any subject. */
const CATALOG_FULL_GENERIC: readonly string[] = [
  "Hi, I'm looking for a tutor and wanted to reach out before booking. I'm lower-intermediate and need help staying consistent. I can do evenings my time, twice a week. Open to a short trial if you have space",
  "Hello, I found your profile on search and you seem like a good fit. I'm still at beginner level but motivated. Mostly need accountability and clear next steps after each lesson. Could we do a 25-min trial?",
  "Hi there, I'm comparing a few tutors for regular lessons. I'm intermediate on paper but I freeze when the topic gets harder. Weeknights work best for me. Let me know trial times if you're taking students",
  "Hi! I'm an adult learner picking this up again after a long gap. I don't need anything fancy, just honest level check and a plan I can follow. Evenings GMT+7 usually. Trial this week would be great",
  "Hello, quick intro from my side, I'm self-studying and hit a wall. I think I'm early intermediate but exams say otherwise. Looking for someone patient with step-by-step practice. Are you free for a short trial?",
  "Hi, I'm scheduling lessons for the next month and liked your approach from the listing. Beginner-to-intermediate range, want practical exercises not long lectures. Twice weekly if possible. Open to trial first",
  "Hi there, I'm not sure I'm at the right level for your classes but I'd like to ask. I'm inconsistent with homework and lose momentum. Could we start with a trial and see what you recommend?",
  "Hello, I'm in Vietnam timezone and need a tutor who can explain things simply. Lower intermediate, biggest issue is applying concepts under light pressure. Weeknight slots preferred. Trial availability?",
  "Hi, I'm preparing for something in the next 6-8 weeks and need structured help. Not complete beginner but gaps everywhere. I can study between sessions. Short trial to align expectations would help",
  "Hi! I learn better with real examples than theory dumps. I'd call myself beginner-intermediate. Looking for regular lessons, not one-off. Evenings work. Happy to do a quick trial lesson first",
];

const LEVEL_BY_SUBJECT: Record<Subject, readonly string[]> = {
  english_general: [
    "I'm around B1 in speaking but my grammar falls apart when I'm nervous",
    "I understand a lot of English media but I still hesitate in live conversation",
  ],
  english_exam: [
    "I'm aiming for IELTS 6.5 and my writing is behind my listening",
    "I need exam-style practice, especially timed tasks and feedback on mistakes",
  ],
  vietnamese: [
    "I'm a beginner with tones and basic phrases, still slow in real conversation",
    "I can order food but I struggle with longer sentences and listening speed",
  ],
  math: [
    "I'm in algebra now and word problems break me more than pure equations",
    "Calculus basics are ok but I lose steps on multi-part questions",
  ],
  biology: [
    "Intro bio student, genetics and cell processes are what I need most",
    "I memorize terms fine but linking concepts across chapters is hard",
  ],
  chemistry: [
    "I'm weak on stoichiometry and balancing more complex equations",
    "Lab-style reasoning is harder for me than memorizing definitions",
  ],
  physics: [
    "Mechanics is my focus, especially free-body diagrams and friction setups",
    "My math is rusty so I slow down when formulas stack up",
  ],
  history: [
    "I know events but my essays and source analysis scores stay low",
    "I need help turning facts into a clear argument under time pressure",
  ],
  literature: [
    "I can summarize texts but deeper themes and essay structure are weak",
    "Poetry analysis especially, I miss what the question is really asking",
  ],
  computer_science: [
    "I'm comfortable with basics like loops but functions and debugging still trip me",
    "Self-taught here, shaky on data structures and how to approach coding problems",
  ],
  economics: [
    "Micro graphs confuse me, shifts vs movements along curves still mix up",
    "I'm ok with concepts but the math parts of problem sets slow me down",
  ],
  accounting: [
    "Debits and credits don't feel automatic yet, journal entries take forever",
    "Intro accounting, trial balance and categorizing transactions are my pain points",
  ],
  geography: [
    "Physical geography clicks sometimes but human geography case studies blur together",
    "Map skills and explaining processes clearly are what I need to improve",
  ],
  art_music: [
    "Adult beginner returning after years away, want casual progress not exam pressure",
    "Technique feedback matters more to me than theory right now",
  ],
};

const GOAL_BY_SUBJECT: Record<Subject, readonly string[]> = {
  english_general: [
    "I want to sound more natural in work meetings and small talk",
    "My goal is smoother conversation with fewer long pauses",
  ],
  english_exam: [
    "I need a realistic study plan with weekly writing and speaking drills",
    "I'm targeting a band jump in the next two months with focused weak spots",
  ],
  vietnamese: [
    "I want practical travel and daily-life conversation, not textbook-only phrases",
    "I'm learning for family visits and need listening practice most",
  ],
  math: [
    "I have a test coming up and need problem-solving strategy, not just answers",
    "I want to fix recurring mistakes on homework before they become habits",
  ],
  biology: [
    "My course exam mixes MCQ and short answers on processes and vocabulary",
    "I need help connecting lecture topics into something I can explain back",
  ],
  chemistry: [
    "Exam prep with mixed calculation and concept questions is the priority",
    "I want to understand mole conversions well enough to stop guessing units",
  ],
  physics: [
    "I need exam-style problems with clear setup steps for each question type",
    "I want intuition for when to use which formula, not memorizing blindly",
  ],
  history: [
    "Essay structure and thesis quality matter more than memorizing more dates",
    "I need practice on document-based questions for my syllabus",
  ],
  literature: [
    "I'm working on comparative essays and tighter analysis paragraphs",
    "I need help reading prompts carefully and answering what they actually ask",
  ],
  computer_science: [
    "I'm building toward interview-style problems but still on fundamentals",
    "I want a project-friendly path, learn by building small apps with guidance",
  ],
  economics: [
    "I need help linking theory to graphs and real-world examples for exams",
    "MBA-style refresh on micro topics is what I'm after",
  ],
  accounting: [
    "I need bookkeeping clarity for a small business, not only textbook drills",
    "Financial vs managerial focus, I want to know which track fits my gaps",
  ],
  geography: [
    "GCSE-style case studies and data response questions are where I lose marks",
    "I need vocabulary support because geography terms in English are dense for me",
  ],
  art_music: [
    "I want feedback on practice routines I can do between lessons",
    "Portfolio-style feedback on a few pieces would help me most",
  ],
};

const CATALOG_FULL_BY_SUBJECT: Record<Subject, readonly string[]> = {
  english_general: [
    "Hi, I'm looking for a general English tutor. I'm around B1, fine reading but I freeze speaking at work. I want conversation-focused lessons twice a week, evenings Vietnam time. Open to a 25-min trial?",
    "Hello, your profile stood out for practical English. I'm lower-intermediate, biggest issue is confidence in meetings. I can study between classes. Could we try a short trial this week?",
    "Hi there, I need help sounding more natural, not textbook English. Listening is ok, speaking rhythm is off. Weeknights GMT+7 work. Let me know if you have trial availability",
  ],
  english_exam: [
    "Hi, I'm preparing for IELTS and need structured help. Currently around 5.5-6.0, writing and speaking lag behind listening. I can do 2 sessions weekly. Would a trial work to map a plan?",
    "Hello, exam prep tutor search, target band 6.5 in ~8 weeks. I need timed practice and honest feedback on essays. Evenings my time. Happy to share a recent mock score if useful",
    "Hi! I'm retaking IELTS and want to stop repeating the same mistakes. Speaking part 2 timing kills me. Looking for regular lessons after a trial if we click",
  ],
  vietnamese: [
    "Hi, I'm learning Vietnamese for family visits. Beginner with tones, I need patient speaking practice. Evenings work best. Are you open for a short trial lesson?",
    "Hello, I can handle basic phrases but listening speed is too fast for me. I want conversation-heavy lessons, not only reading. Twice a week possible. Trial slot this week?",
    "Hi there, beginner here looking for a tutor who explains slowly and clearly. My goal is daily-life conversation confidence. GMT+7 evenings. Open to trial first",
  ],
  math: [
    "Hi, I need math help with algebra word problems and exam-style questions. I'm in high school level, inconsistent on multi-step work. Twice weekly evenings. Trial available?",
    "Hello, calculus intro is ok but I lose marks on setup and checking steps. Looking for a tutor who shows strategy, not just answers. Short trial to see fit?",
    "Hi! Math is my weak subject, especially translating word problems into equations. I can practice between sessions. Weeknights Vietnam time. Open to 25-min trial",
  ],
  biology: [
    "Hi, intro biology student here. Genetics and cell processes confuse me more than memorizing terms. I have an exam in a few weeks. Evenings work. Trial lesson possible?",
    "Hello, I'm struggling to connect lecture topics into answers I can explain. Not a total beginner but gaps everywhere. Looking for regular help after a trial if it clicks",
    "Hi there, biology vocabulary is fine but application questions trip me up. I want practice explaining processes clearly. GMT+7 schedule. Short trial this week?",
  ],
  chemistry: [
    "Hi, I need chemistry help, especially stoichiometry and balancing trickier equations. Intro college level. I study between classes. Evenings preferred. Open to trial?",
    "Hello, lab reasoning and unit conversions are my weak spots. I don't want only memorization. Twice a week could work. Would a 25-min trial make sense?",
    "Hi! AP-style problem mix is what I'm facing. Organic section especially shaky. Looking for structured feedback. Weeknights my time. Trial availability?",
  ],
  physics: [
    "Hi, physics mechanics is my focus, free-body diagrams and friction setups confuse me. Math is a bit rusty. Evenings GMT+7. Open to a short trial?",
    "Hello, I'm prepping for physics exams and need clear problem setup steps. Concepts make sense until numbers show up. Regular lessons after trial if helpful",
    "Hi there, returning to physics after a break. Kinematics needs a refresh before harder topics. Patient explanations help me most. Trial this week?",
  ],
  history: [
    "Hi, I need history tutoring focused on essays and source analysis, not more fact lists. Exam essays score low despite knowing events. Evenings work. Trial ok?",
    "Hello, thesis statements and structured arguments are my weak spot. 20th century syllabus. I can draft between lessons. Short trial to align approach?",
    "Hi! Document-based questions are where I lose marks. I want a clear method. Twice weekly possible. Vietnam evenings. Open to trial lesson",
  ],
  literature: [
    "Hi, literature essay help is what I need, especially analysis depth beyond summary. Studying novel + poetry mix. Evenings GMT+7. Trial lesson available?",
    "Hello, English isn't my first language and I miss subtle themes in texts. I want essay structure practice. Regular lessons after trial if we're a match",
    "Hi there, comparative essay prep for school exam. Irony and tone questions always get me. Weeknights work. Could we do a quick trial?",
  ],
  computer_science: [
    "Hi, I'm looking for a CS tutor. Beginner-intermediate with Python, shaky on functions and debugging. Small uni project coming up. Evenings GMT+7. Trial this week?",
    "Hello, self-taught dev needing help with fundamentals before interview prep. Recursion and basic data structures are weak. Twice weekly possible. Open to short trial",
    "Hi! I can write small programs but panic on errors and logic bugs. Want hands-on practice, not only slides. Weeknights Vietnam time. 25-min trial?",
  ],
  economics: [
    "Hi, I need economics tutoring with graph practice and real examples. Micro focus, curves still mix me up. Exam in ~6 weeks. Evenings work. Trial slot?",
    "Hello, AP macro style prep, shifts vs movements along curves are killing me. I want weekly structure. GMT+7 nights. Happy to trial first",
    "Hi there, MBA refresh on intermediate micro, game theory especially. Math parts slow me down. Regular lessons if trial goes well",
  ],
  accounting: [
    "Hi, intro accounting student, debits and credits aren't automatic yet. Trial balance never ties on first try. I need patient drill + concepts. Evenings. Trial ok?",
    "Hello, small business bookkeeping is my real goal, not only textbook problems. Categories are messy in spreadsheets. Weeknights work. Short trial?",
    "Hi! Managerial vs financial split at uni, weak on break-even and costing questions. Exam-style practice would help. Open to trial lesson",
  ],
  geography: [
    "Hi, geography help needed for case studies and data response questions. Physical topics ok, human geography details blur. GCSE-style exam. Evenings. Trial?",
    "Hello, contour maps and process explanations are weak for me. Visual learner needing clear steps. Twice weekly maybe. GMT+7. Trial availability?",
    "Hi there, geography vocabulary in English is dense for me as non-native speaker. I want slower terminology build + exam technique. Short trial?",
  ],
  art_music: [
    "Hi, adult beginner on piano again after a long break. Casual goals, not exam track. Technique feedback between lessons would help. Evenings. Trial lesson?",
    "Hello, self-taught guitarist never learned theory properly. Want practical lessons mixing playing and basics. Weeknights work. Open to 25-min trial",
    "Hi! Watercolor practice, blends turn muddy and I can't fix it alone. Short demos help me most. Vietnam timezone evenings. Trial this week?",
  ],
};

const COMPOSED_RATE = 0.38;

function composeCatalogOutreach(subject: Subject): string {
  const parts: string[] = [pick(OPENINGS)];
  const subjectLines = pickN(
    [...LEVEL_BY_SUBJECT[subject], ...GOAL_BY_SUBJECT[subject]],
    2,
  );
  parts.push(...subjectLines);
  if (Math.random() < 0.72) {
    parts.push(pick(SCHEDULE_LINES));
  }
  if (Math.random() < 0.88) {
    parts.push(pick(CLOSINGS));
  }
  if (parts.length < 3) {
    parts.push(pick(LEVEL_GENERIC), pick(GOAL_GENERIC));
  }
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

/** One cold catalog DM for this subject (before sanitization). */
export function pickCatalogOutreachMessage(subject: Subject): string {
  return sanitizeCatalogOutreachCopy(pickRawCatalogOutreach(subject));
}
