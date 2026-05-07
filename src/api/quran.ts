const BASE_URL = 'https://api.quran.com/api/v4';
const VERSE_AUDIO_CDN = 'https://verses.quran.com/';

// ── Types ────────────────────────────────────────────────────────────────────

export interface SurahMeta {
  number: number;
  name: string;           // Arabic name
  englishName: string;
  englishNameTranslation: string;
  numberOfAyahs: number;
  revelationType: string;
  pages: [number, number]; // [startPage, endPage] in Medina Mushaf
}

export interface WordInfo {
  position: number;
  textUthmani: string;
  translation: string;
  transliteration: string;
  charType: 'word' | 'end';
}

/** Word data for QCF font-based rendering */
export interface QcfWordData {
  position: number;
  verseKey: string;
  lineNumber: number;
  pageNumber: number;
  codeV2: string;
  textUthmani: string;
  charType: 'word' | 'end' | 'pause' | 'sajdah' | 'rub-el-hizb';
  translation?: string;
  transliteration?: string;
  audioUrl?: string;
}

/** Word-level audio timing segment: [wordPosition, startMs, endMs] */
export type AudioSegment = [number, number, number];

/** Verse timing with word-level segments */
export interface VerseTiming {
  verseKey: string;
  timestampFrom: number;
  timestampTo: number;
  duration: number;
  segments: AudioSegment[];
}

/** Chapter audio data with word timing */
export interface ChapterAudioData {
  audioUrl: string;
  duration: number;
  verseTimings: VerseTiming[];
}

export interface PageVerse {
  verseKey: string;       // e.g. "1:1"
  verseNumber: number;
  textUthmani: string;    // Arabic text
  translation?: string;   // Joined later
  audioUrl?: string;      // Joined later
  words?: WordInfo[];     // Word-by-word data (optional)
}

export interface ReciterInfo {
  id: number;
  name: string;
  style: string | null;
}

export interface TranslatorInfo {
  id: number;
  name: string;
  authorName: string;
  languageName: string;
}

export interface TafsirInfo {
  id: number;
  name: string;
  authorName: string;
  languageName: string;
}

// ── Curated lists ────────────────────────────────────────────────────────────

export const FAMOUS_TRANSLATORS: TranslatorInfo[] = [
  { id: 20, name: 'Saheeh International', authorName: 'Saheeh International', languageName: 'english' },
  { id: 85, name: 'Abdul Haleem', authorName: 'M.A.S. Abdel Haleem', languageName: 'english' },
  { id: 22, name: 'Yusuf Ali', authorName: 'Abdullah Yusuf Ali', languageName: 'english' },
  { id: 19, name: 'Pickthall', authorName: 'Mohammed Marmaduke Pickthall', languageName: 'english' },
  { id: 84, name: 'Mufti Taqi Usmani', authorName: 'Mufti Taqi Usmani', languageName: 'english' },
  { id: 203, name: 'Hilali & Khan', authorName: 'Muhammad Taqi-ud-Din al-Hilali & Muhammad Muhsin Khan', languageName: 'english' },
  { id: 95, name: 'Abul Ala Maududi', authorName: 'Sayyid Abul Ala Maududi', languageName: 'english' },
];

export const FAMOUS_TAFSIRS: TafsirInfo[] = [
  // English tafsirs
  { id: 169, name: 'Ibn Kathir (Abridged)', authorName: 'Hafiz Ibn Kathir', languageName: 'english' },
  { id: 168, name: "Ma'arif al-Qur'an", authorName: 'Mufti Muhammad Shafi', languageName: 'english' },
  { id: 817, name: 'Tazkirul Quran', authorName: 'Maulana Wahiduddin Khan', languageName: 'english' },
  // Classical Arabic tafsirs
  { id: 14, name: 'تفسير ابن كثير', authorName: 'Ibn Kathir', languageName: 'arabic' },
  { id: 15, name: 'تفسير الطبري', authorName: 'Ibn Jarir al-Tabari', languageName: 'arabic' },
  { id: 20, name: 'تفسير الجلالين', authorName: 'Al-Suyuti & Al-Mahalli', languageName: 'arabic' },
  { id: 90, name: 'تفسير القرطبي', authorName: 'Al-Qurtubi', languageName: 'arabic' },
  { id: 91, name: 'تفسير السعدي', authorName: 'Abd al-Rahman al-Sa\'di', languageName: 'arabic' },
  { id: 16, name: 'التفسير الميسر', authorName: 'King Fahd Quran Complex', languageName: 'arabic' },
];

export const FAMOUS_RECITERS: ReciterInfo[] = [
  { id: 7, name: 'Mishari Rashid al-Afasy', style: 'Murattal' },
  { id: 1, name: 'AbdulBaset AbdulSamad', style: 'Mujawwad' },
  { id: 2, name: 'AbdulBaset AbdulSamad', style: 'Murattal' },
  { id: 3, name: 'Abdur-Rahman as-Sudais', style: null },
  { id: 4, name: 'Abu Bakr al-Shatri', style: null },
  { id: 5, name: 'Hani ar-Rifai', style: null },
  { id: 6, name: 'Mahmoud Khalil Al-Husary', style: null },
  { id: 8, name: 'Mohamed Siddiq al-Minshawi', style: null },
  { id: 10, name: "Sa'ud ash-Shuraym", style: null },
];

// ── Fetch functions ──────────────────────────────────────────────────────────

export async function fetchSurahList(): Promise<SurahMeta[]> {
  const res = await fetch(`${BASE_URL}/chapters`);
  if (!res.ok) throw new Error('Failed to fetch surah list');
  const json = await res.json();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return json.chapters.map((c: any) => ({
    number: c.id,
    name: c.name_arabic,
    englishName: c.name_simple,
    englishNameTranslation: c.translated_name?.name ?? c.name_simple,
    numberOfAyahs: c.verses_count,
    revelationType: c.revelation_place === 'makkah' ? 'Meccan' : 'Medinan',
    pages: c.pages as [number, number],
  }));
}

/** Fetch verses for a Mushaf page (Arabic text + verse keys) */
export async function fetchPageVerses(
  pageNumber: number,
  signal?: AbortSignal,
): Promise<PageVerse[]> {
  const res = await fetch(
    `${BASE_URL}/verses/by_page/${pageNumber}?fields=text_uthmani,verse_key`,
    { signal },
  );
  if (!res.ok) throw new Error(`Failed to fetch verses for page ${pageNumber}`);
  const json = await res.json();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return json.verses.map((v: any) => ({
    verseKey: v.verse_key,
    verseNumber: v.verse_number,
    textUthmani: v.text_uthmani,
  }));
}

/** Fetch word-by-word data for a Mushaf page (translations + transliterations) */
export async function fetchPageWords(
  pageNumber: number,
  signal?: AbortSignal,
): Promise<Record<string, WordInfo[]>> {
  const res = await fetch(
    `${BASE_URL}/verses/by_page/${pageNumber}?language=en&words=true&word_fields=text_uthmani,translation&fields=verse_key&per_page=50`,
    { signal },
  );
  if (!res.ok) throw new Error(`Failed to fetch words for page ${pageNumber}`);
  const json = await res.json();
  const map: Record<string, WordInfo[]> = {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const v of json.verses as any[]) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    map[v.verse_key] = (v.words as any[])
      .filter((w) => w.char_type_name === 'word' || w.char_type_name === 'end')
      .map((w) => ({
        position: w.position,
        textUthmani: w.text_uthmani ?? w.text,
        translation: w.translation?.text ?? '',
        transliteration: w.transliteration?.text ?? '',
        charType: w.char_type_name as 'word' | 'end',
      }));
  }
  return map;
}

/** Fetch translations for a Mushaf page (returns texts in verse order) */
export async function fetchPageTranslation(
  pageNumber: number,
  translationId: number,
  signal?: AbortSignal,
): Promise<string[]> {
  const res = await fetch(
    `${BASE_URL}/quran/translations/${translationId}?page_number=${pageNumber}`,
    { signal },
  );
  if (!res.ok) throw new Error(`Failed to fetch translations for page ${pageNumber}`);
  const json = await res.json();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return json.translations.map((t: any) => t.text as string);
}

/** Fetch tafsir for a single verse */
export async function fetchVerseTafsir(
  verseKey: string,
  tafsirId: number,
  signal?: AbortSignal,
): Promise<string> {
  const res = await fetch(
    `${BASE_URL}/tafsirs/${tafsirId}/by_ayah/${verseKey}`,
    { signal },
  );
  if (!res.ok) throw new Error(`Failed to fetch tafsir for ${verseKey}`);
  const json = await res.json();
  return json.tafsir?.text ?? '';
}

/** Look up which Mushaf page a specific verse appears on */
export async function fetchVersePageNumber(verseKey: string): Promise<number> {
  const res = await fetch(`${BASE_URL}/verses/by_key/${verseKey}?fields=page_number`);
  if (!res.ok) throw new Error(`Failed to fetch page for ${verseKey}`);
  const json = await res.json();
  return json.verse?.page_number ?? 1;
}

/** Fetch per-verse audio URLs for a page */
export async function fetchPageAudio(
  pageNumber: number,
  reciterId: number,
  signal?: AbortSignal,
): Promise<Record<string, string>> {
  const res = await fetch(
    `${BASE_URL}/quran/recitations/${reciterId}?page_number=${pageNumber}`,
    { signal },
  );
  if (!res.ok) throw new Error(`Failed to fetch audio for page ${pageNumber}`);
  const json = await res.json();
  const map: Record<string, string> = {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  for (const f of json.audio_files as any[]) {
    map[f.verse_key] = `${VERSE_AUDIO_CDN}${f.url}`;
  }
  return map;
}

/** Verse bounding lines within a page — used to position clickable overlays */
export interface VerseBounds {
  verseKey: string;
  lineStart: number;
  lineEnd: number;
}

/** Fetch the line-number bounds (start/end) for every verse on a Mushaf page */
export async function fetchPageVerseBounds(
  pageNumber: number,
  signal?: AbortSignal,
): Promise<VerseBounds[]> {
  const res = await fetch(
    `${BASE_URL}/verses/by_page/${pageNumber}?words=true&fields=verse_key`,
    { signal },
  );
  if (!res.ok) throw new Error(`Failed to fetch verse bounds for page ${pageNumber}`);
  const json = await res.json();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (json.verses as any[]).map((v) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const lines: number[] = (v.words as any[])
      .filter((w) => w.char_type_name === 'word' || w.char_type_name === 'end')
      .map((w) => w.line_number as number)
      .filter((n) => typeof n === 'number' && !isNaN(n));
    return {
      verseKey: v.verse_key as string,
      lineStart: lines.length > 0 ? Math.min(...lines) : 1,
      lineEnd: lines.length > 0 ? Math.max(...lines) : 1,
    };
  });
}

// ── Page image ───────────────────────────────────────────────────────────────

// ── Translation (MyMemory free API) ──────────────────────────────────────────

export interface TranslationLanguage {
  code: string;
  name: string;
}

export const TRANSLATION_LANGUAGES: TranslationLanguage[] = [
  { code: 'en', name: 'English' },
  { code: 'fr', name: 'French' },
  { code: 'es', name: 'Spanish' },
  { code: 'tr', name: 'Turkish' },
  { code: 'ur', name: 'Urdu' },
  { code: 'id', name: 'Indonesian' },
  { code: 'ms', name: 'Malay' },
  { code: 'bn', name: 'Bengali' },
  { code: 'ru', name: 'Russian' },
  { code: 'de', name: 'German' },
];

/** Strip HTML tags and return an array of text blocks (one per paragraph/heading) */
function htmlToBlocks(html: string): string[] {
  // Split on block-level tags
  const blocks = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|blockquote)>/gi, '|||BLOCK|||')
    .replace(/<[^>]+>/g, '')
    .split('|||BLOCK|||')
    .map((b) => b.trim())
    .filter(Boolean);
  return blocks.length > 0 ? blocks : [html.replace(/<[^>]+>/g, '').trim()];
}

/** Split a text block into chunks ≤ maxLen at Arabic/common punctuation */
function splitAtPunctuation(text: string, maxLen = 400): string[] {
  if (text.length <= maxLen) return [text];
  const chunks: string[] = [];
  let remaining = text;
  while (remaining.length > maxLen) {
    let splitIdx = -1;
    // Search backward from maxLen for a punctuation boundary
    for (let i = maxLen; i > maxLen * 0.3; i--) {
      if ('؟؛.!?\n'.includes(remaining[i])) {
        splitIdx = i + 1;
        break;
      }
    }
    if (splitIdx === -1) splitIdx = maxLen; // hard split
    chunks.push(remaining.slice(0, splitIdx).trim());
    remaining = remaining.slice(splitIdx).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

/** Translate Arabic text to target language using MyMemory API */
export async function translateText(
  arabicHtml: string,
  targetLang: string,
  signal?: AbortSignal,
): Promise<string[]> {
  const blocks = htmlToBlocks(arabicHtml);
  const translatedBlocks: string[] = [];

  for (const block of blocks) {
    const chunks = splitAtPunctuation(block);
    const translatedChunks: string[] = [];

    for (const chunk of chunks) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}&langpair=ar|${targetLang}&de=azmilmacksood@hotmail.com`;
      const res = await fetch(url, { signal });
      if (!res.ok) {
        console.error('Translation API error:', res.status, res.statusText);
        throw new Error(`Translation failed (${res.status})`);
      }
      const json = await res.json();
      if (json.responseStatus !== 200) {
        console.error('Translation API response error:', json.responseDetails);
        throw new Error(json.responseDetails || 'Translation failed');
      }
      translatedChunks.push(json.responseData?.translatedText ?? chunk);
    }

    translatedBlocks.push(translatedChunks.join(' '));
  }

  return translatedBlocks;
}

// ── Page image ───────────────────────────────────────────────────────────────

/** King Fahd Complex Mushaf page images (843×1140 JPGs, CORS open) */
export function getMushafPageImageUrl(pageNumber: number): string {
  return `https://raw.githubusercontent.com/QuranHub/quran-pages-images/main/kfgqpc/hafs-wasat/${pageNumber}.jpg`;
}

// ── Search ───────────────────────────────────────────────────────────────────

export interface SearchResult {
  verseKey: string;
  text: string;
  highlightedText: string;
}

/**
 * Search the Quran using quran.com API.
 * Returns matching verses with highlighted text.
 */
export async function searchQuran(query: string, page = 1): Promise<{
  results: SearchResult[];
  totalResults: number;
  totalPages: number;
  currentPage: number;
}> {
  const params = new URLSearchParams({
    q: query,
    size: '10',
    page: String(page),
    language: 'en',
  });
  const res = await fetch(`${BASE_URL}/search?${params}`);
  if (!res.ok) throw new Error(`Search failed: ${res.status}`);
  const json = await res.json();

  const results: SearchResult[] = (json.search?.results ?? []).map((r: {
    verse_key: string;
    text: string;
    translations?: { text: string }[];
  }) => ({
    verseKey: r.verse_key,
    text: r.text,
    highlightedText: r.translations?.[0]?.text ?? r.text,
  }));

  return {
    results,
    totalResults: json.search?.total_results ?? 0,
    totalPages: json.search?.total_pages ?? 0,
    currentPage: json.search?.current_page ?? page,
  };
}

// ── QCF Font-Based Mushaf ────────────────────────────────────────────────────

const QCF_FONT_CDN = 'https://static.qurancdn.com/fonts/quran/hafs/v2/woff2';

/** Get the QCF v2 font URL for a specific page */
export function getQcfFontUrl(pageNumber: number): string {
  return `${QCF_FONT_CDN}/p${pageNumber}.woff2`;
}

/** Get the font-face name for a specific page */
export function getQcfFontFaceName(pageNumber: number): string {
  return `QCF2_P${String(pageNumber).padStart(3, '0')}`;
}

/**
 * Fetch word-level data for a Mushaf page with QCF v2 code and line positions.
 *
 * The API groups verses by "starting page", but spillover occurs both ways:
 * - Forward: a verse starting on page N-1 may have words on page N
 * - Reverse: a verse starting on page N+1 may have words on page N
 * We fetch pages N-1, N, and N+1, then filter by page_number === N.
 * Spillover words are only included on lines that are empty in the main response.
 */
export async function fetchPageQcfWords(
  pageNumber: number,
  signal?: AbortSignal,
): Promise<QcfWordData[]> {
  const buildUrl = (p: number) =>
    `${BASE_URL}/verses/by_page/${p}?words=true&word_fields=code_v2,line_number,text_uthmani,position,char_type_name,page_number,audio_url&translation_fields=text&translations=20&language=en&per_page=50`;

  const pagesToFetch = [pageNumber];
  if (pageNumber > 1) pagesToFetch.push(pageNumber - 1);
  if (pageNumber < 604) pagesToFetch.push(pageNumber + 1);

  const responses = await Promise.all(
    pagesToFetch.map((p) => fetch(buildUrl(p), { signal })),
  );
  for (const res of responses) {
    if (!res.ok) throw new Error(`Failed to fetch QCF words for page ${pageNumber}`);
  }

  const jsons = await Promise.all(responses.map((r) => r.json()));

  // Extract all words with page_number matching the target page from all responses
  // Use a Set to deduplicate words that appear in multiple responses
  const seen = new Set<string>();
  const words: QcfWordData[] = [];

  for (const json of jsons) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const v of (json.verses as any[])) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      for (const w of v.words as any[]) {
        if ((w.page_number ?? pageNumber) !== pageNumber) continue;
        const key = `${v.verse_key}:${w.position}`;
        if (seen.has(key)) continue;
        seen.add(key);
        words.push({
          position: w.position,
          verseKey: v.verse_key,
          lineNumber: w.line_number,
          pageNumber: pageNumber,
          codeV2: w.code_v2 ?? '',
          textUthmani: w.text_uthmani ?? w.text ?? '',
          charType: w.char_type_name,
          translation: w.translation?.text,
          transliteration: w.transliteration?.text,
          audioUrl: w.audio_url ? `https://audio.qurancdn.com/${w.audio_url}` : undefined,
        });
      }
    }
  }

  return words;
}

const AUDIO_CDN_BASE = 'https://api.qurancdn.com/api/qdc/audio/reciters';

/**
 * Fetch chapter audio with word-level timing segments.
 * Returns the full chapter MP3 URL and per-verse timing with word segments.
 */
export async function fetchChapterAudioWithSegments(
  reciterId: number,
  chapterNumber: number,
  signal?: AbortSignal,
): Promise<ChapterAudioData | null> {
  const res = await fetch(
    `${AUDIO_CDN_BASE}/${reciterId}/audio_files?chapter_number=${chapterNumber}&segments=true`,
    { signal },
  );
  if (!res.ok) return null;
  const json = await res.json();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const file = (json.audio_files as any[])?.[0];
  if (!file) return null;

  return {
    audioUrl: file.audio_url,
    duration: file.duration ?? 0,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    verseTimings: (file.verse_timings ?? []).map((vt: any) => ({
      verseKey: vt.verse_key,
      timestampFrom: vt.timestamp_from,
      timestampTo: vt.timestamp_to,
      duration: vt.duration ?? (vt.timestamp_to - vt.timestamp_from),
      segments: (vt.segments ?? []) as AudioSegment[],
    })),
  };
}

/** Group QCF words by line number for page layout */
export function groupWordsByLine(words: QcfWordData[]): Map<number, QcfWordData[]> {
  const lines = new Map<number, QcfWordData[]>();
  for (const word of words) {
    const line = lines.get(word.lineNumber);
    if (line) {
      line.push(word);
    } else {
      lines.set(word.lineNumber, [word]);
    }
  }
  // Sort words within each line by verse order then position
  for (const [, lineWords] of lines) {
    lineWords.sort((a, b) => {
      const [aSurah, aAyah] = a.verseKey.split(':').map(Number);
      const [bSurah, bAyah] = b.verseKey.split(':').map(Number);
      if (aSurah !== bSurah) return aSurah - bSurah;
      if (aAyah !== bAyah) return aAyah - bAyah;
      return a.position - b.position;
    });
  }
  return lines;
}
