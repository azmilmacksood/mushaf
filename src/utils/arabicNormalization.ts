/**
 * Arabic text normalization utilities for comparing Uthmani Quran text
 * (fully voweled) against speech-to-text output (no diacritics).
 */

// Unicode ranges for Arabic diacritics (tashkeel)
// Note: \u0670 (dagger alef) excluded — we convert it to regular alef instead of removing
const TASHKEEL_REGEX = /[\u064B-\u065F\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06FC]/g;

// Arabic presentation forms (ligatures like ﻻ ﻷ ﻹ ﻵ)
const PRESENTATION_FORMS: [RegExp, string][] = [
  [/[\uFEFB\uFEFC]/g, 'لا'],   // lam-alef
  [/[\uFEF7\uFEF8]/g, 'لا'],   // lam-alef with hamza above
  [/[\uFEF9\uFEFA]/g, 'لا'],   // lam-alef with hamza below
  [/[\uFEF5\uFEF6]/g, 'لا'],   // lam-alef with madda
];

/** Remove all Arabic diacritics (Fatha, Damma, Kasra, Shadda, Sukun, Tanween, etc.) */
export function removeTashkeel(text: string): string {
  return text
    .replace(/\u0671/g, '\u0627') // Alef Wasla → regular Alef
    .replace(TASHKEEL_REGEX, '');
}

/**
 * Strict normalization — preserves hamza as a single form.
 * Better for distinguishing between similar words.
 */
export function normalizeArabicStrict(text: string): string {
  let t = removeTashkeel(text).normalize('NFKC');
  // Decompose presentation forms first
  for (const [pattern, replacement] of PRESENTATION_FORMS) {
    t = t.replace(pattern, replacement);
  }
  t = t.replace(/[\u0640\u200B-\u200F\uFEFF\u200C\u200D]/g, ''); // tatweel + zero-width
  t = t.replace(/\u0670/g, '\u0627');           // dagger alef → regular alef
  t = t.replace(/[إأآٱ]/g, 'ا');             // all Alef variants → plain Alef
  t = t.replace(/[ؤئ]/g, 'ء');              // Normalize hamza carriers to standalone hamza
  t = t.replace(/ى/g, 'ي');                  // Alif Maqsura → Ya
  t = t.replace(/ة/g, 'ه');                  // Ta Marbuta → Ha
  t = t.replace(/ا{2,}/g, 'ا');              // Collapse consecutive alefs
  t = t.replace(/[^\u0621-\u064A\u0671-\u06D5\s]/g, '');
  t = t.replace(/\s+/g, ' ');
  return t.trim();
}

/**
 * Loose normalization — removes hamza entirely for maximum fuzzy matching.
 * Used as fallback when strict matching fails.
 */
export function normalizeArabicLoose(text: string): string {
  let t = removeTashkeel(text).normalize('NFKC');
  for (const [pattern, replacement] of PRESENTATION_FORMS) {
    t = t.replace(pattern, replacement);
  }
  t = t.replace(/[\u0640\u200B-\u200F\uFEFF\u200C\u200D]/g, '');
  t = t.replace(/\u0670/g, '\u0627');
  t = t.replace(/[إأآٱ]/g, 'ا');
  t = t.replace(/[ؤئء]/g, '');               // Remove all hamza forms entirely
  t = t.replace(/ى/g, 'ي');
  t = t.replace(/ة/g, 'ه');
  t = t.replace(/ا{2,}/g, 'ا');
  t = t.replace(/[^\u0621-\u064A\u0671-\u06D5\s]/g, '');
  t = t.replace(/\s+/g, ' ');
  return t.trim();
}

/**
 * Default normalization — uses loose mode for backward compatibility.
 */
export function normalizeArabic(text: string): string {
  return normalizeArabicLoose(text);
}

/** Check if a character is an Arabic letter (excluding diacritics) */
export function isArabicLetter(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return code >= 0x0621 && code <= 0x064A;
}
