/**
 * Arabic text normalization utilities for comparing Uthmani Quran text
 * (fully voweled) against speech-to-text output (no diacritics).
 */

// Unicode ranges for Arabic diacritics (tashkeel)
// Note: \u0670 (dagger alef) excluded — we convert it to regular alef instead of removing
const TASHKEEL_REGEX = /[\u064B-\u065F\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06FC]/g;

/** Remove all Arabic diacritics (Fatha, Damma, Kasra, Shadda, Sukun, Tanween, etc.) */
export function removeTashkeel(text: string): string {
  return text
    .replace(/\u0671/g, '\u0627') // Alef Wasla → regular Alef
    .replace(TASHKEEL_REGEX, '');
}

/**
 * Fully normalize Arabic text for comparison.
 * Strips diacritics, normalizes Alef/Hamza variants, removes tatweel,
 * removes non-Arabic characters, and normalizes common Quran spelling variants.
 */
export function normalizeArabic(text: string): string {
  let t = removeTashkeel(text).normalize('NFC');
  t = t.replace(/[\u0640\u200B-\u200F\uFEFF\u200C\u200D]/g, ''); // tatweel + zero-width chars
  t = t.replace(/\u0670/g, '\u0627');           // dagger alef → regular alef
  t = t.replace(/[إأآٱ]/g, 'ا');             // all Alef variants → plain Alef
  t = t.replace(/[ؤئء]/g, '');               // Remove all hamza forms entirely
  t = t.replace(/ى/g, 'ي');                  // Alif Maqsura → Ya
  t = t.replace(/ة/g, 'ه');                  // Ta Marbuta → Ha
  t = t.replace(/لا/g, 'لا');                // Lam-Alef ligature → plain lam+alef
  // Collapse consecutive alefs (الرحمٰن/الرحمان → الرحمن)
  t = t.replace(/ا{2,}/g, 'ا');
  // Keep only Arabic letters and spaces; remove digits, punctuation, ornamental marks
  t = t.replace(/[^\u0621-\u064A\u0671-\u06D5\s]/g, '');
  t = t.replace(/\s+/g, ' ');                // collapse whitespace
  return t.trim();
}

/** Check if a character is an Arabic letter (excluding diacritics) */
export function isArabicLetter(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return code >= 0x0621 && code <= 0x064A;
}
