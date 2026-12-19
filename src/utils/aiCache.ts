/**
 * Client-side response cache for AI chat queries.
 * Stores responses in localStorage with TTL to avoid redundant API calls.
 */

const CACHE_PREFIX = 'ai_cache_';
const MAX_CACHE_ENTRIES = 500;
const DEFAULT_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

interface CacheEntry {
  answer: string;
  followUps?: string[];
  actualTier?: string;
  timestamp: number;
}

function generateKey(question: string, verseKey?: string, tier?: string): string {
  const normalized = question.toLowerCase().trim();
  const parts = [normalized, verseKey || '', tier || 'scholar'];
  return CACHE_PREFIX + hashCode(parts.join('|'));
}

function hashCode(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

export function getCachedResponse(question: string, verseKey?: string, tier?: string): CacheEntry | null {
  try {
    const key = generateKey(question, verseKey, tier);
    const stored = localStorage.getItem(key);
    if (!stored) return null;

    const entry: CacheEntry = JSON.parse(stored);
    if (Date.now() - entry.timestamp > DEFAULT_TTL_MS) {
      localStorage.removeItem(key);
      return null;
    }
    return entry;
  } catch {
    return null;
  }
}

export function setCachedResponse(
  question: string,
  verseKey: string | undefined,
  tier: string | undefined,
  answer: string,
  followUps?: string[],
  actualTier?: string
): void {
  try {
    const key = generateKey(question, verseKey, tier);
    const entry: CacheEntry = {
      answer,
      followUps,
      actualTier,
      timestamp: Date.now(),
    };
    localStorage.setItem(key, JSON.stringify(entry));
    pruneCache();
  } catch {
    // Storage full or unavailable — silently ignore
  }
}

function pruneCache(): void {
  try {
    const cacheKeys: { key: string; timestamp: number }[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(CACHE_PREFIX)) {
        try {
          const entry: CacheEntry = JSON.parse(localStorage.getItem(key)!);
          cacheKeys.push({ key, timestamp: entry.timestamp });
        } catch {
          localStorage.removeItem(key!);
        }
      }
    }
    if (cacheKeys.length > MAX_CACHE_ENTRIES) {
      cacheKeys.sort((a, b) => a.timestamp - b.timestamp);
      const toRemove = cacheKeys.slice(0, cacheKeys.length - MAX_CACHE_ENTRIES);
      toRemove.forEach(({ key }) => localStorage.removeItem(key));
    }
  } catch {
    // Ignore pruning errors
  }
}
