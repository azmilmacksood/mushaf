import { useState, useEffect, useMemo, useRef } from 'react';

const IMAGE_CDN = 'https://files.quran.app/hafs/madani/width_1920';
const IMAGE_WIDTH = 1920;
const IMAGE_HEIGHT = 3106;

interface GlyphData {
  sura: number;
  ayah: number;
  position: number;
  line: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

type AyahInfoData = Record<string, number[][]>;

let ayahInfoData: AyahInfoData | null = null;
let loadPromise: Promise<AyahInfoData> | null = null;

async function loadAyahInfo(): Promise<AyahInfoData> {
  if (ayahInfoData) return ayahInfoData;
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    const CACHE_KEY = 'ayahinfo-v1';
    try {
      const cache = await caches.open('mushaf-data');
      const cached = await cache.match(CACHE_KEY);
      if (cached) {
        ayahInfoData = await cached.json();
        return ayahInfoData!;
      }
    } catch { /* unavailable */ }

    const res = await fetch('/data/ayahinfo.json');
    if (!res.ok) throw new Error('Failed to load ayahinfo');
    const data: AyahInfoData = await res.json();
    ayahInfoData = data;

    try {
      const cache = await caches.open('mushaf-data');
      await cache.put(CACHE_KEY, new Response(JSON.stringify(data), {
        headers: { 'Content-Type': 'application/json' },
      }));
    } catch { /* ignore */ }
    return data;
  })();
  return loadPromise;
}

function getPageGlyphs(pageNumber: number): GlyphData[] {
  if (!ayahInfoData) return [];
  const raw = ayahInfoData[String(pageNumber)];
  if (!raw) return [];
  return raw.map(([sura, ayah, position, line, minX, maxX, minY, maxY]) => ({
    sura, ayah, position, line, minX, maxX, minY, maxY,
  }));
}

function getPageImageUrl(page: number): string {
  return `${IMAGE_CDN}/page${String(page).padStart(3, '0')}.png`;
}

interface MushafImagePageProps {
  pageNumber: number;
  activeVerseKey: string | null;
  selectedVerseKey: string | null;
  onVerseSelect?: (verseKey: string) => void;
}

export function MushafImagePage({
  pageNumber,
  activeVerseKey,
  selectedVerseKey,
  onVerseSelect,
}: MushafImagePageProps) {
  const [glyphs, setGlyphs] = useState<GlyphData[]>([]);
  const [imageLoaded, setImageLoaded] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setImageLoaded(false);
    loadAyahInfo().then(() => {
      setGlyphs(getPageGlyphs(pageNumber));
    });
  }, [pageNumber]);

  // Group glyphs by verse for highlighting
  const verseRects = useMemo(() => {
    const highlightKey = activeVerseKey || selectedVerseKey;
    if (!highlightKey || glyphs.length === 0) return [];

    const [sura, ayah] = highlightKey.split(':').map(Number);
    const verseGlyphs = glyphs.filter(g => g.sura === sura && g.ayah === ayah);
    if (verseGlyphs.length === 0) return [];

    // Group by line for per-line highlight rectangles
    const byLine = new Map<number, GlyphData[]>();
    for (const g of verseGlyphs) {
      if (!byLine.has(g.line)) byLine.set(g.line, []);
      byLine.get(g.line)!.push(g);
    }

    const rects: { x: number; y: number; width: number; height: number }[] = [];
    for (const lineGlyphs of byLine.values()) {
      const minX = Math.min(...lineGlyphs.map(g => g.minX));
      const maxX = Math.max(...lineGlyphs.map(g => g.maxX));
      const minY = Math.min(...lineGlyphs.map(g => g.minY));
      const maxY = Math.max(...lineGlyphs.map(g => g.maxY));
      rects.push({
        x: (minX / IMAGE_WIDTH) * 100,
        y: (minY / IMAGE_HEIGHT) * 100,
        width: ((maxX - minX) / IMAGE_WIDTH) * 100,
        height: ((maxY - minY) / IMAGE_HEIGHT) * 100,
      });
    }
    return rects;
  }, [glyphs, activeVerseKey, selectedVerseKey]);

  // Handle click to select verse
  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onVerseSelect || !containerRef.current || glyphs.length === 0) return;

    const rect = containerRef.current.getBoundingClientRect();
    const clickX = ((e.clientX - rect.left) / rect.width) * IMAGE_WIDTH;
    const clickY = ((e.clientY - rect.top) / rect.height) * IMAGE_HEIGHT;

    // Find which glyph was clicked
    for (const g of glyphs) {
      // Note: in RTL, minX < maxX but both represent left-to-right pixel positions
      const gMinX = Math.min(g.minX, g.maxX);
      const gMaxX = Math.max(g.minX, g.maxX);
      if (clickX >= gMinX && clickX <= gMaxX && clickY >= g.minY && clickY <= g.maxY) {
        onVerseSelect(`${g.sura}:${g.ayah}`);
        return;
      }
    }
  };

  return (
    <div
      ref={containerRef}
      className="mushaf-image-page"
      onClick={handleClick}
      style={{ position: 'relative', width: '100%', maxHeight: '100%', aspectRatio: `${IMAGE_WIDTH}/${IMAGE_HEIGHT}` }}
    >
      <img
        src={getPageImageUrl(pageNumber)}
        alt={`Mushaf page ${pageNumber}`}
        className="mushaf-image-page__img"
        onLoad={() => setImageLoaded(true)}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          opacity: imageLoaded ? 1 : 0,
          transition: 'opacity 0.2s',
        }}
        draggable={false}
      />
      {/* Verse highlight overlays */}
      {imageLoaded && verseRects.map((r, i) => (
        <div
          key={i}
          className="mushaf-image-page__highlight"
          style={{
            position: 'absolute',
            left: `${r.x}%`,
            top: `${r.y}%`,
            width: `${r.width}%`,
            height: `${r.height}%`,
            backgroundColor: 'rgba(16, 185, 129, 0.2)',
            borderRadius: '4px',
            pointerEvents: 'none',
          }}
        />
      ))}
      {!imageLoaded && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-6 h-6 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
        </div>
      )}
    </div>
  );
}
