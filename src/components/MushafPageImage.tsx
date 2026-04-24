import { useState } from 'react';
import { getMushafPageImageUrl } from '../api/quran';
import type { VerseBounds } from '../api/quran';

// Approximate layout constants for the KFGQPC Hafs Wasat mushaf page images.
// The text area sits between ~9 % and ~93 % of the image height.
const TEXT_TOP_PCT = 9;
const TEXT_BOTTOM_PCT = 7; // percentage from the bottom

interface MushafPageImageProps {
  pageNumber: number;
  verseBounds?: VerseBounds[];
  selectedVerseKey?: string | null;
  onVerseSelect?: (verseKey: string) => void;
}

export function MushafPageImage({
  pageNumber,
  verseBounds,
  selectedVerseKey,
  onVerseSelect,
}: MushafPageImageProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  // Determine the range of line numbers present on this page so we can map
  // them to percentage-based y-coordinates within the text area.
  const allLines = verseBounds?.flatMap((v) => [v.lineStart, v.lineEnd]) ?? [];
  const minLine = allLines.length > 0 ? Math.min(...allLines) : 1;
  const maxLine = allLines.length > 0 ? Math.max(...allLines) : 15;
  const totalLines = maxLine - minLine + 1;
  const textAreaPct = 100 - TEXT_TOP_PCT - TEXT_BOTTOM_PCT;
  const linePct = totalLines > 0 ? textAreaPct / totalLines : textAreaPct;

  return (
    <div className="mushaf-image-container">
      <img
        src={getMushafPageImageUrl(pageNumber)}
        alt={`Mushaf page ${pageNumber}`}
        className="mushaf-page-img"
        draggable={false}
      />

      {verseBounds && verseBounds.length > 0 && onVerseSelect && (
        <svg
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            cursor: 'pointer',
          }}
          xmlns="http://www.w3.org/2000/svg"
        >
          {verseBounds.map((v) => {
            // Map API line numbers to percentage-based y-coordinates:
            //   yStart = top of the first line occupied by this verse
            //   yEnd   = bottom of the last line (+1 gives the line's bottom edge)
            const yStart = TEXT_TOP_PCT + (v.lineStart - minLine) * linePct;
            const yEnd = TEXT_TOP_PCT + (v.lineEnd - minLine + 1) * linePct;
            const height = yEnd - yStart;
            const isSelected = v.verseKey === selectedVerseKey;
            const isHovered = v.verseKey === hoveredKey;

            return (
              <rect
                key={v.verseKey}
                x="1%"
                y={`${yStart}%`}
                width="98%"
                height={`${height}%`}
                fill={
                  isSelected
                    ? 'rgba(16, 185, 129, 0.28)'
                    : isHovered
                    ? 'rgba(16, 185, 129, 0.14)'
                    : 'transparent'
                }
                stroke={isSelected ? 'rgba(16, 185, 129, 0.7)' : 'transparent'}
                strokeWidth="1.5"
                rx="3"
                role="button"
                aria-label={`Select verse ${v.verseKey}`}
                tabIndex={0}
                onClick={() => onVerseSelect(v.verseKey)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') onVerseSelect(v.verseKey);
                }}
                onMouseEnter={() => setHoveredKey(v.verseKey)}
                onMouseLeave={() => setHoveredKey(null)}
              >
                <title>{v.verseKey}</title>
              </rect>
            );
          })}
        </svg>
      )}
    </div>
  );
}
