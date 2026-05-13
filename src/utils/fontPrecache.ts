/**
 * Background font pre-cacher.
 * Downloads all 604 QCF page fonts into the service worker cache
 * or browser cache on first load for offline availability.
 */

const TOTAL_PAGES = 604;
const FONT_CDN = 'https://static.qurancdn.com/fonts/quran/hafs/v2/woff2';
const CACHE_NAME = 'qcf-fonts';
const STORAGE_KEY = 'font_precache_progress';
const CONCURRENCY = 6;

export interface FontCacheProgress {
  cached: number;
  total: number;
  done: boolean;
}

function getFontUrl(page: number): string {
  return `${FONT_CDN}/p${page}.woff2`;
}

/** Get current download progress from localStorage */
export function getFontCacheProgress(): FontCacheProgress {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) return JSON.parse(stored);
  } catch { /* ignore */ }
  return { cached: 0, total: TOTAL_PAGES, done: false };
}

/**
 * Pre-cache all 604 QCF fonts in the background.
 * Uses Cache API if available (service worker), otherwise fetches to warm browser cache.
 * Calls onProgress with download progress.
 */
export async function precacheAllFonts(
  onProgress?: (progress: FontCacheProgress) => void
): Promise<void> {
  const progress = getFontCacheProgress();
  if (progress.done) {
    onProgress?.({ cached: TOTAL_PAGES, total: TOTAL_PAGES, done: true });
    return;
  }

  const useCache = 'caches' in self;
  let cache: Cache | null = null;
  if (useCache) {
    cache = await caches.open(CACHE_NAME);
  }

  // Find which pages still need downloading
  const pagesToFetch: number[] = [];
  for (let p = 1; p <= TOTAL_PAGES; p++) {
    const url = getFontUrl(p);
    if (cache) {
      const existing = await cache.match(url);
      if (existing) continue;
    }
    pagesToFetch.push(p);
  }

  let cached = TOTAL_PAGES - pagesToFetch.length;
  onProgress?.({ cached, total: TOTAL_PAGES, done: false });

  if (pagesToFetch.length === 0) {
    const done = { cached: TOTAL_PAGES, total: TOTAL_PAGES, done: true };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(done));
    onProgress?.(done);
    return;
  }

  // Download in batches with concurrency limit
  let index = 0;

  async function fetchNext(): Promise<void> {
    while (index < pagesToFetch.length) {
      const page = pagesToFetch[index++];
      const url = getFontUrl(page);
      try {
        if (cache) {
          const response = await fetch(url, { mode: 'cors' });
          if (response.ok) {
            await cache.put(url, response);
          }
        } else {
          // No Cache API — just fetch to warm browser HTTP cache
          await fetch(url, { mode: 'cors' });
        }
        cached++;
        const prog = { cached, total: TOTAL_PAGES, done: false };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(prog));
        onProgress?.(prog);
      } catch {
        // Skip failed pages — will be retried on next app open
      }
    }
  }

  const workers = Array.from({ length: CONCURRENCY }, () => fetchNext());
  await Promise.all(workers);

  const final = { cached, total: TOTAL_PAGES, done: cached >= TOTAL_PAGES };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(final));
  onProgress?.(final);
}
