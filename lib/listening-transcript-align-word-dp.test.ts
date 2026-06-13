/**
 * Unit tests for word-level DP listening transcript alignment.
 * Run: npm run listening:align-test
 */
import assert from "node:assert/strict";
import {
    ALIGN_SCORE_NUMBER,
    alignTokenPairScore,
    canonicalAlignCompound,
    canonicalAlignToken,
} from "./listening-transcript-fuzzy";
import {
    alignParagraphsToWhisperWords,
    alignScriptToWhisperGlobal,
    tokenizeScriptParagraphs,
    tokenizeWhisperWords,
    type TranscriptParagraph,
    type WhisperAlignWord,
} from "./listening-transcript-align";

function testNumberEquivalence(): void {
    const twentyFive = canonicalAlignToken("25");
    const words = canonicalAlignCompound(["twenty", "five"]);
    assert.equal(twentyFive, "n:25");
    assert.equal(words, "n:25");
    assert.equal(
        alignTokenPairScore(twentyFive, "25", words!, "twenty five"),
        ALIGN_SCORE_NUMBER,
    );
}

function testTimeEquivalence(): void {
    const clock = canonicalAlignToken("9 30");
    const spoken = canonicalAlignCompound(["nine", "thirty"]);
    assert.equal(clock, "t:9:30");
    assert.equal(spoken, "t:9:30");
    assert.equal(
        alignTokenPairScore(clock, "9 30", spoken!, "nine thirty"),
        ALIGN_SCORE_NUMBER,
    );
}

function testFillerSkipDoesNotBreakAlignment(): void {
    const paragraphs: TranscriptParagraph[] = [
        { index: 0, plainText: "The library opens at 9:30." },
    ];
    const whisperWords: WhisperAlignWord[] = [
        { word: "Well", start: 10, end: 10.2 },
        { word: "the", start: 10.2, end: 10.35 },
        { word: "library", start: 10.35, end: 10.8 },
        { word: "opens", start: 10.8, end: 11.1 },
        { word: "at", start: 11.1, end: 11.2 },
        { word: "nine", start: 11.2, end: 11.45 },
        { word: "thirty", start: 11.45, end: 11.8 },
    ];

    const scriptTokens = tokenizeScriptParagraphs(paragraphs);
    const whisperTokens = tokenizeWhisperWords(whisperWords);
    const pairs = alignScriptToWhisperGlobal(scriptTokens, whisperTokens);

    const libraryPair = pairs.find(
        (p) => p.script?.norm === "library" && p.whisper?.norm === "library",
    );
    assert.ok(libraryPair, "library should align despite leading filler");

    const timeline = alignParagraphsToWhisperWords(paragraphs, whisperWords);
    assert.equal(timeline.length, 1);
    assert.equal(timeline[0]!.startSec, 10.2);
    assert.equal(timeline[0]!.endSec, 11.8);
}

function testParagraphTimingFromMappedWords(): void {
    const paragraphs: TranscriptParagraph[] = [
        { index: 0, plainText: "Good morning." },
        { index: 1, plainText: "The pool opens at twenty-five past nine." },
    ];
    const whisperWords: WhisperAlignWord[] = [
        { word: "Good", start: 1, end: 1.2 },
        { word: "morning", start: 1.2, end: 1.6 },
        { word: "The", start: 5, end: 5.1 },
        { word: "pool", start: 5.1, end: 5.4 },
        { word: "opens", start: 5.4, end: 5.7 },
        { word: "at", start: 5.7, end: 5.8 },
        { word: "twenty", start: 5.8, end: 6.1 },
        { word: "five", start: 6.1, end: 6.3 },
        { word: "past", start: 6.3, end: 6.5 },
        { word: "nine", start: 6.5, end: 6.8 },
    ];

    const timeline = alignParagraphsToWhisperWords(paragraphs, whisperWords);
    assert.equal(timeline.length, 2);
    assert.equal(timeline[0]!.startSec, 1);
    assert.equal(timeline[0]!.endSec, 1.6);
    assert.equal(timeline[1]!.startSec, 5);
    assert.equal(timeline[1]!.endSec, 6.8);
}

function run(): void {
    testNumberEquivalence();
    testTimeEquivalence();
    testFillerSkipDoesNotBreakAlignment();
    testParagraphTimingFromMappedWords();
    console.log("listening-transcript-align-word-dp: all tests passed");
}

run();
