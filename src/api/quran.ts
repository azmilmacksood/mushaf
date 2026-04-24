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

export interface PageVerse {
  verseKey: string;       // e.g. "1:1"
  verseNumber: number;
  textUthmani: string;    // Arabic text
  translation?: string;   // Joined later
  audioUrl?: string;      // Joined later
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

/** King Fahd Complex Mushaf page images (843×1140 JPGs, CORS open) */
export function getMushafPageImageUrl(pageNumber: number): string {
  return `https://raw.githubusercontent.com/QuranHub/quran-pages-images/main/kfgqpc/hafs-wasat/${pageNumber}.jpg`;
}
