/** English ↔ Vietnamese pair from whether the selection contains Vietnamese letters. */
export function translateLangPair(text: string): {
    sourceLang: string;
    targetLang: string;
} {
    const hasVietnamese = /[\u00C0-\u1EF9]/.test(text);
    return {
        sourceLang: hasVietnamese ? "Vietnamese" : "English",
        targetLang: hasVietnamese ? "English" : "Vietnamese",
    };
}
