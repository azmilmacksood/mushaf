/**
 * Ayahinfo line-number lookup.
 * Uses the physical Medina mushaf layout from ayahinfo_1920.db
 * as the authoritative source for which line each word belongs to.
 */
import ayahinfoData from '../data/ayahinfo-lines.json';

// Build a lookup map: "page:sura:ayah:position" → lineNumber
const lineMap = new Map<string, number>();

for (const [page, entries] of Object.entries(ayahinfoData as Record<string, number[][]>)) {
  for (const [sura, ayah, pos, line] of entries) {
    lineMap.set(`${page}:${sura}:${ayah}:${pos}`, line);
  }
}

/**
 * Get the authoritative line number for a word from the physical Medina mushaf layout.
 * @returns The correct line number, or undefined if not found in ayahinfo.
 */
export function getAyahinfoLine(
  pageNumber: number,
  suraNumber: number,
  ayahNumber: number,
  position: number,
): number | undefined {
  return lineMap.get(`${pageNumber}:${suraNumber}:${ayahNumber}:${position}`);
}
