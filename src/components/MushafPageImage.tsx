import { useMemo, useRef, useState, useEffect } from 'react';
import { getMushafPageImageUrl } from '../api/quran';
import type { AyahCoord } from '../api/quran';

/**
 * Source coordinate space (from GitCreativeCode/quran-ayah-coords).
 * Coords range: ~46–992 X, ~25–1616 Y. These are pixel positions in the
 * original high-res King Fahd Complex scans. We pad slightly beyond the
 * observed maximums to account for the full page extent.
 */
const SOURCE_WIDTH = 1006;
const SOURCE_HEIGHT = 1644;

interface MushafPageImageProps {
  pageNumber: number;
  coords: AyahCoord[];
  /** Currently highlighted verse key, e.g. "5:3" */
  activeVerseKey: string | null;
  /** Chapter number being recited (for filtering overlays) */
  selectedChapter: number;
  onVerseClick?: (verseKey: string) => void;
}

export function MushafPageImage({
  pageNumber,
  coords,
  activeVerseKey,
  selectedChapter,
  onVerseClick,
}: MushafPageImageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [imgSize, setImgSize] = useState<{ w: number; h: number } | null>(null);

  // Track rendered image size for coordinate scaling
  useEffect(() => {
    const el = containerRef.current?.querySelector('img');
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          setImgSize({ w: width, h: height });
        }
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [pageNumber]);

  // Group coord segments by verse key
  const verseSegments = useMemo(() => {
    const map = new Map<string, AyahCoord[]>();
    for (const c of coords) {
      const key = `${c.surah_number}:${c.ayah_number}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(c);
    }
    return map;
  }, [coords]);

  const scaleX = imgSize ? imgSize.w / SOURCE_WIDTH : 0;
  const scaleY = imgSize ? imgSize.h / SOURCE_HEIGHT : 0;

  return (
    <div
      ref={containerRef}
      className="mushaf-image-container"
    >
      <img
        src={getMushafPageImageUrl(pageNumber)}
        alt={`Mushaf page ${pageNumber}`}
        className="mushaf-page-img"
        draggable={false}
        onLoad={(e) => {
          const img = e.currentTarget;
          setImgSize({ w: img.clientWidth, h: img.clientHeight });
        }}
      />

      {/* Ayah highlight overlays */}
      {imgSize && [...verseSegments.entries()].map(([verseKey, segments]) => {
        const isActive = verseKey === activeVerseKey;
        const chNum = parseInt(verseKey.split(':')[0], 10);
        const isSelectedChapter = chNum === selectedChapter;

        return segments.map((seg, i) => (
          <div
            key={`${verseKey}-${i}`}
            className={[
              'mushaf-verse-overlay',
              isActive ? 'mushaf-verse-active' : '',
              !isSelectedChapter ? 'mushaf-verse-other' : '',
            ].join(' ')}
            style={{
              left: seg.min_x * scaleX,
              top: seg.min_y * scaleY,
              width: (seg.max_x - seg.min_x) * scaleX,
              height: (seg.max_y - seg.min_y) * scaleY,
            }}
            onClick={() => isSelectedChapter && onVerseClick?.(verseKey)}
            title={verseKey}
          />
        ));
      })}
    </div>
  );
}
