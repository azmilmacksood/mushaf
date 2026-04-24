const BASE_URL = 'https://api.quran.com/api/v4';

export interface SurahMeta {
  number: number;
  name: string;           // Arabic name
  englishName: string;
  englishNameTranslation: string;
  numberOfAyahs: number;
  revelationType: string;
  pages: [number, number]; // [startPage, endPage] in Medina Mushaf
}

export interface QuranWord {
  position: number;
  text_uthmani: string;
  code_v2: string;           // QCF v2 glyph character (PUA codepoint)
  line_number: number;
  page_number: number;
  char_type_name: 'word' | 'end' | 'pause';
}

export interface Ayah {
  number: number;          // verse number in surah
  verse_key: string;       // e.g. "1:1"
  words: QuranWord[];
}

export interface SurahData {
  meta: SurahMeta;
  ayahs: Ayah[];
}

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

// ── Audio timing data ────────────────────────────────────────────────────────

export interface WordSegment {
  wordPosition: number; // 1-based position within the verse
  startMs: number;
  endMs: number;
}

export interface VerseTiming {
  verseKey: string;
  timestampFrom: number;
  timestampTo: number;
  segments: WordSegment[];
}

export interface ChapterAudio {
  audioUrl: string;
  duration: number;
  verseTimings: VerseTiming[];
}

const AUDIO_CDN = 'https://api.qurancdn.com/api/qdc/audio/reciters';
const DEFAULT_RECITER_ID = 7; // Mishary Alafasy

export async function fetchChapterAudio(
  chapterNumber: number,
  reciterId = DEFAULT_RECITER_ID
): Promise<ChapterAudio> {
  const res = await fetch(
    `${AUDIO_CDN}/${reciterId}/audio_files?chapter=${chapterNumber}&segments=true`
  );
  if (!res.ok) throw new Error(`Failed to fetch audio for chapter ${chapterNumber}`);
  const json = await res.json();
  const file = json.audio_files[0];
  return {
    audioUrl: file.audio_url,
    duration: file.duration,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    verseTimings: file.verse_timings.map((vt: any) => ({
      verseKey: vt.verse_key,
      timestampFrom: vt.timestamp_from,
      timestampTo: vt.timestamp_to,
      // Filter out malformed segments (some have only 1 element)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      segments: (vt.segments as any[][])
        .filter((s: number[]) => s.length >= 3)
        .map((s: number[]) => ({
          wordPosition: s[0],
          startMs: s[1],
          endMs: s[2],
        })),
    })),
  };
}

export async function fetchSurah(number: number): Promise<SurahData> {
  const res = await fetch(
    `${BASE_URL}/verses/by_chapter/${number}?language=ar&words=true&word_fields=text_uthmani,code_v2,line_number,page_number&per_page=300`
  );
  if (!res.ok) throw new Error(`Failed to fetch surah ${number}`);
  const json = await res.json();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ayahs: Ayah[] = json.verses.map((v: any) => ({
    number: v.verse_number,
    verse_key: v.verse_key,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    words: v.words.map((w: any) => ({
      position: w.position,
      text_uthmani: w.text_uthmani ?? '',
      code_v2: w.code_v2 ?? '',
      line_number: w.line_number,
      page_number: w.page_number,
      char_type_name: w.char_type_name,
    })),
  }));

  const chaptersRes = await fetch(`${BASE_URL}/chapters/${number}`);
  const chaptersJson = await chaptersRes.json();
  const c = chaptersJson.chapter;

  return {
    meta: {
      number: c.id,
      name: c.name_arabic,
      englishName: c.name_simple,
      englishNameTranslation: c.translated_name?.name ?? c.name_simple,
      numberOfAyahs: c.verses_count,
      revelationType: c.revelation_place === 'makkah' ? 'Meccan' : 'Medinan',
      pages: c.pages as [number, number],
    },
    ayahs,
  };
}

// ── Page image + ayah coordinate data ────────────────────────────────────────

/** CDN for Medina Mushaf page images (654×960 PNGs, CORS open) */
export function getMushafPageImageUrl(pageNumber: number): string {
  const padded = String(pageNumber).padStart(3, '0');
  return `https://www.mp3quran.net/api/quran_pages_arabic/${padded}.png`;
}

/** Bounding box for one ayah segment on a page */
export interface AyahCoord {
  page_number: number;
  line_number: number;
  surah_number: number;
  ayah_number: number;
  position: number;
  min_x: number;
  max_x: number;
  min_y: number;
  max_y: number;
}

const COORDS_BASE =
  'https://raw.githubusercontent.com/GitCreativeCode/quran-ayah-coords/main/glyph_coords';

export async function fetchPageCoords(pageNumber: number): Promise<AyahCoord[]> {
  const res = await fetch(`${COORDS_BASE}/${pageNumber}.json`);
  if (!res.ok) throw new Error(`Failed to fetch coords for page ${pageNumber}`);
  return res.json();
}
