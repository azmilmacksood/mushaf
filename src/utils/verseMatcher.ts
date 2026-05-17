/**
 * Fuzzy verse matching for recitation mode.
 * Matches speech-to-text output against known verse text using Levenshtein distance.
 */

import { distance } from 'fastest-levenshtein';
import { normalizeArabic } from './arabicNormalization';
import type { PageVerse } from '../api/quran';

export interface VerseMatch {
  verseKey: string;
  confidence: number;     // 0.0 to 1.0
  verseIndex: number;     // index in the input verse array
}

/**
 * Compute similarity between two strings using Levenshtein distance.
 * Returns a value from 0 (completely different) to 1 (identical).
 */
export function levenshteinSimilarity(a: string, b: string): number {
  if (!a.length && !b.length) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return 1 - distance(a, b) / maxLen;
}

/**
 * Match a transcript segment against a set of verses.
 * Only searches forward from `startIndex` to respect sequential recitation.
 *
 * @param transcript - Raw speech-to-text output (Arabic, no diacritics)
 * @param verses - The verse list to search against
 * @param startIndex - Start searching from this verse index (inclusive)
 * @param lookahead - How many verses ahead to search (default: 5)
 * @param threshold - Minimum confidence to consider a match (default: 0.55)
 */
export function matchVerseToTranscript(
  transcript: string,
  verses: PageVerse[],
  startIndex = 0,
  lookahead = 5,
  threshold = 0.55,
): VerseMatch | null {
  const normalizedTranscript = normalizeArabic(transcript);
  if (!normalizedTranscript) return null;

  const endIndex = Math.min(verses.length, startIndex + lookahead);
  let bestMatch: VerseMatch | null = null;

  for (let i = startIndex; i < endIndex; i++) {
    const verse = verses[i];
    if (!verse.textUthmani) continue;

    const normalizedVerse = normalizeArabic(verse.textUthmani);

    // Full verse comparison
    const fullSim = levenshteinSimilarity(normalizedTranscript, normalizedVerse);

    // Also try partial matching — the user may be mid-verse
    // Compare transcript against the beginning of the verse
    const verseStart = normalizedVerse.slice(0, normalizedTranscript.length + 10);
    const partialSim = levenshteinSimilarity(normalizedTranscript, verseStart);

    const confidence = Math.max(fullSim, partialSim);

    if (confidence >= threshold && (!bestMatch || confidence > bestMatch.confidence)) {
      bestMatch = {
        verseKey: verse.verseKey,
        confidence,
        verseIndex: i,
      };
    }
  }

  return bestMatch;
}

/**
 * Sliding window matcher that accumulates transcript text and tracks progress.
 */
export class RecitationTracker {
  private accumulatedText = '';
  private currentVerseIndex = 0;
  private verses: PageVerse[] = [];
  private threshold: number;

  constructor(verses: PageVerse[], threshold = 0.55) {
    this.verses = verses;
    this.threshold = threshold;
  }

  /** Update the verse list (e.g., on page change) */
  setVerses(verses: PageVerse[]): void {
    this.verses = verses;
    this.currentVerseIndex = 0;
    this.accumulatedText = '';
  }

  /** Process a new transcript segment from speech recognition */
  processTranscript(newText: string): VerseMatch | null {
    this.accumulatedText += ' ' + newText;

    // Keep a sliding window of the last ~200 characters
    if (this.accumulatedText.length > 200) {
      this.accumulatedText = this.accumulatedText.slice(-200);
    }

    const match = matchVerseToTranscript(
      this.accumulatedText.trim(),
      this.verses,
      this.currentVerseIndex,
      8, // lookahead
      this.threshold,
    );

    if (match && match.verseIndex > this.currentVerseIndex) {
      // Advance the cursor — user has moved to the next verse
      this.currentVerseIndex = match.verseIndex;
      this.accumulatedText = ''; // reset accumulation for next verse
    }

    return match;
  }

  /** Reset tracking state */
  reset(): void {
    this.accumulatedText = '';
    this.currentVerseIndex = 0;
  }

  getCurrentVerseIndex(): number {
    return this.currentVerseIndex;
  }
}
