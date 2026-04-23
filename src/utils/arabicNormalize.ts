/**
 * Normalize an Arabic string for fuzzy matching:
 * - Remove all tashkeel (diacritics): harakat, shadda, tanwin (U+064B–U+065F)
 * - Remove tatweel (U+0640)
 * - Normalize alef variants → bare alef (U+0627)
 * - Normalize teh marbuta → heh (U+0647) for end-of-word tolerance
 */
export function normalizeArabic(word: string): string {
  return word
    .replace(/[\u064B-\u065F\u0670]/g, '') // diacritics
    .replace(/\u0640/g, '')                 // tatweel
    .replace(/[أإآٱ]/g, 'ا')               // alef variants
    .replace(/ة/g, 'ه')                    // teh marbuta → heh
    .replace(/ى/g, 'ي')                    // alef maqsura → ya
    .trim();
}

/**
 * Split a verse text into individual word strings.
 * Filters out empty tokens that arise from multiple spaces.
 */
export function splitVerseWords(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}
