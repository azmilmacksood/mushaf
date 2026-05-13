/**
 * Static mushaf layout — uses fai9al7dad's QCF v2 glyph data
 * for fully offline page rendering without API dependency.
 *
 * Line assignments use QCF v2's original layout (matching the glyph design).
 * The API is only needed for translations/tafsir.
 */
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
 * Get QCF word data for a page from the static layout.
 * Uses fai9al7dad's original line assignments (matched to v2 glyph design).
 */
export function getStaticPageWords(pageNumber: number): QcfWordData[] | null {
  if (!layoutData) return null;

  const page = layoutData[String(pageNumber)];
  if (!page) return null;

  const words: QcfWordData[] = [];
  const lineNums = Object.keys(page).map(Number).sort((a, b) => a - b);

  for (const lineNumber of lineNums) {
    const lineWords = page[String(lineNumber)];
    for (let i = 0; i < lineWords.length; i++) {
      const w = lineWords[i];
      // Skip bismillah/surah-header words (verse X:0)
      if (w.v.endsWith(':0')) continue;

      words.push({
        position: i + 1,
        verseKey: w.v,
        lineNumber,
        pageNumber,
        codeV2: w.t,
        textUthmani: '',
        charType: w.c === 'e' ? 'end' : 'word',
      });
    }
  }

  return words;
}

/**
 * Check if the static layout is loaded and ready.
 */
export function isLayoutReady(): boolean {
  return layoutData !== null;
}
