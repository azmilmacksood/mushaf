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

export async function fetchSurah(number: number): Promise<SurahData> {
  const res = await fetch(
    `${BASE_URL}/verses/by_chapter/${number}?language=ar&words=true&word_fields=text_uthmani,line_number,page_number&per_page=300`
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
      text_uthmani: w.text_uthmani,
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
