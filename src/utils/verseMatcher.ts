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
 * Uses multiple strategies: direct match, substring containment, and partial start match.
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
  if (!normalizedTranscript || normalizedTranscript.length < 3) return null;

  const endIndex = Math.min(verses.length, startIndex + lookahead);
  let bestMatch: VerseMatch | null = null;

  for (let i = startIndex; i < endIndex; i++) {
    const verse = verses[i];
    if (!verse.textUthmani) continue;

    const normalizedVerse = normalizeArabic(verse.textUthmani);
    if (!normalizedVerse) continue;

    // Strategy 1: Full verse comparison (works when transcript ≈ full verse)
    const fullSim = levenshteinSimilarity(normalizedTranscript, normalizedVerse);

    // Strategy 2: Partial match — compare transcript to verse start
    // (user is mid-verse, has only recited the beginning)
    const verseStart = normalizedVerse.slice(0, normalizedTranscript.length + 5);
    const partialStartSim = levenshteinSimilarity(normalizedTranscript, verseStart);

    // Strategy 3: Substring containment — check if transcript is contained within verse
    // Use a sliding window over the verse to find best local alignment
    let substringBestSim = 0;
    if (normalizedTranscript.length < normalizedVerse.length) {
      const windowSize = normalizedTranscript.length + 5;
      const step = Math.max(1, Math.floor(normalizedTranscript.length / 4));
      for (let j = 0; j <= normalizedVerse.length - normalizedTranscript.length + 5; j += step) {
        const window = normalizedVerse.slice(j, j + windowSize);
        const localSim = levenshteinSimilarity(normalizedTranscript, window);
        if (localSim > substringBestSim) substringBestSim = localSim;
      }
    }

    const confidence = Math.max(fullSim, partialStartSim, substringBestSim);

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
 * Sliding window matcher that tracks progress through verses.
 * Tries matching each new transcript segment directly, and also
 * accumulated text from the current verse attempt.
 */
export class RecitationTracker {
  private accumulatedText = '';
  private currentVerseIndex = 0;
  private verses: PageVerse[] = [];
  private threshold: number;

  constructor(verses: PageVerse[], threshold = 0.30) {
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
    // Only search within current page verses (small lookahead since pages have few verses)
    const remainingVerses = this.verses.length - this.currentVerseIndex;
    const lookahead = Math.min(remainingVerses, 5);

    // Strategy A: Try matching the new segment alone (fresh utterance = one verse)
    const directMatch = matchVerseToTranscript(
      newText,
      this.verses,
      this.currentVerseIndex,
      lookahead,
      this.threshold,
    );

    // Strategy B: Try accumulated text (user reciting across multiple utterances)
    this.accumulatedText = (this.accumulatedText + ' ' + newText).trim();
    // Keep accumulated text short — max ~80 chars to avoid dilution
    if (this.accumulatedText.length > 80) {
      this.accumulatedText = this.accumulatedText.slice(-80);
    }

    const accMatch = matchVerseToTranscript(
      this.accumulatedText,
      this.verses,
      this.currentVerseIndex,
      lookahead,
      this.threshold,
    );

    // Pick the better match
    const match = (directMatch && accMatch)
      ? (directMatch.confidence >= accMatch.confidence ? directMatch : accMatch)
      : (directMatch || accMatch);

    if (match && match.verseIndex >= this.currentVerseIndex) {
      // Advance the cursor if user moved to next verse
      if (match.verseIndex > this.currentVerseIndex) {
        this.currentVerseIndex = match.verseIndex;
        this.accumulatedText = ''; // reset for next verse
      }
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
