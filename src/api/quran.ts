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

// ── Page image ───────────────────────────────────────────────────────────────

/** King Fahd Complex Mushaf page images (843×1140 JPGs, CORS open) */
export function getMushafPageImageUrl(pageNumber: number): string {
  return `https://raw.githubusercontent.com/QuranHub/quran-pages-images/main/kfgqpc/hafs-wasat/${pageNumber}.jpg`;
}
