/**
 * Static mushaf layout — combines fai9al7dad's QCF v2 glyph data
 * with ayahinfo_1920's physical Medina mushaf line assignments.
 *
 * This eliminates the quran.com API dependency for page rendering.
 * The API is only needed for translations/tafsir.
 */
import { getAyahinfoLine } from '../utils/ayahinfoLayout';
import type { QcfWordData } from '../api/quran';

interface LayoutWord {
  t: string;  // QCF glyph text (code_v2)
  v: string;  // verse key "chapter:verse"
  c?: string; // "e" for end-of-verse marker
}

type LayoutPage = Record<string, LayoutWord[]>;
type LayoutData = Record<string, LayoutPage>;

let layoutData: LayoutData | null = null;
let loadPromise: Promise<LayoutData> | null = null;

/**
 * Loads the static mushaf layout data.
 * Fetches once and caches in memory + Cache API for offline use.
 */
export async function loadMushafLayout(): Promise<LayoutData> {
  if (layoutData) return layoutData;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    const CACHE_KEY = 'mushaf-layout-v2';
    try {
      const cache = await caches.open('mushaf-data');
      const cached = await cache.match(CACHE_KEY);
      if (cached) {
        layoutData = await cached.json();
        return layoutData!;
      }
    } catch { /* Cache API unavailable */ }

    const res = await fetch('/data/mushaf-layout.json');
    if (!res.ok) throw new Error('Failed to load mushaf layout data');

    const data: LayoutData = await res.json();
    layoutData = data;

    try {
      const cache = await caches.open('mushaf-data');
      await cache.put(CACHE_KEY, new Response(JSON.stringify(data), {
        headers: { 'Content-Type': 'application/json' },
      }));
    } catch { /* ignore cache write errors */ }

    return data;
  })();

  return loadPromise;
}

/**
 * Get QCF word data for a page from the static layout,
 * with line numbers overridden by ayahinfo (physical mushaf).
 *
 * Word positions are computed per-verse (not per-line) to correctly
 * map to ayahinfo's position field.
 */
export function getStaticPageWords(pageNumber: number): QcfWordData[] | null {
  if (!layoutData) return null;

  const page = layoutData[String(pageNumber)];
  if (!page) return null;

  // First pass: collect all words in reading order, compute position within verse
  const allWords: { glyph: string; verseKey: string; charType: 'word' | 'end'; versePos: number }[] = [];
  const versePosCounter = new Map<string, number>();

  // Iterate lines in order (fai9al7dad's original line order = reading order)
  const lineNums = Object.keys(page).map(Number).sort((a, b) => a - b);
  for (const lineNum of lineNums) {
    const lineWords = page[String(lineNum)];
    for (const w of lineWords) {
      // Skip bismillah/surah-header words (verse X:0)
      if (w.v.endsWith(':0')) continue;

      const count = (versePosCounter.get(w.v) ?? 0) + 1;
      versePosCounter.set(w.v, count);

      allWords.push({
        glyph: w.t,
        verseKey: w.v,
        charType: w.c === 'e' ? 'end' : 'word',
        versePos: count,
      });
    }
  }

  // Second pass: assign line numbers from ayahinfo
  const words: QcfWordData[] = [];
  for (const w of allWords) {
    const [sura, ayah] = w.verseKey.split(':').map(Number);
    const ayahinfoLine = getAyahinfoLine(pageNumber, sura, ayah, w.versePos);

    // Fall back to a reasonable default if ayahinfo doesn't have this word
    // (e.g., end markers that ayahinfo counts differently)
    if (ayahinfoLine === undefined) continue;

    words.push({
      position: w.versePos,
      verseKey: w.verseKey,
      lineNumber: ayahinfoLine,
      pageNumber,
      codeV2: w.glyph,
      textUthmani: '',
      charType: w.charType,
    });
  }

  return words;
}

/**
 * Check if the static layout is loaded and ready.
 */
export function isLayoutReady(): boolean {
  return layoutData !== null;
}
