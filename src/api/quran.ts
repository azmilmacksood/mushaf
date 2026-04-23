const BASE_URL = 'https://api.alquran.cloud/v1';

export interface SurahMeta {
  number: number;
  name: string;           // Arabic name
  englishName: string;
  englishNameTranslation: string;
  numberOfAyahs: number;
  revelationType: string;
}

export interface Ayah {
  number: number;          // global ayah number
  numberInSurah: number;
  text: string;            // Uthmani Arabic text
}

export interface SurahData {
  meta: SurahMeta;
  ayahs: Ayah[];
}

export async function fetchSurahList(): Promise<SurahMeta[]> {
  const res = await fetch(`${BASE_URL}/surah`);
  if (!res.ok) throw new Error('Failed to fetch surah list');
  const json = await res.json();
  return json.data as SurahMeta[];
}

export async function fetchSurah(number: number): Promise<SurahData> {
  const res = await fetch(`${BASE_URL}/surah/${number}/quran-uthmani`);
  if (!res.ok) throw new Error(`Failed to fetch surah ${number}`);
  const json = await res.json();
  const data = json.data;
  return {
    meta: {
      number: data.number,
      name: data.name,
      englishName: data.englishName,
      englishNameTranslation: data.englishNameTranslation,
      numberOfAyahs: data.numberOfAyahs,
      revelationType: data.revelationType,
    },
    ayahs: data.ayahs as Ayah[],
  };
}
