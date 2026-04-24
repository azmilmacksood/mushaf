import { getMushafPageImageUrl } from '../api/quran';
import type { VerseBounds } from '../api/quran';

const TEXT_TOP_PCT = 9;
const TEXT_BOTTOM_PCT = 7;

interface MushafPageImageProps {
  pageNumber: number;
  verseBounds?: VerseBounds[];
  onVerseSelect?: (verseKey: string) => void;
}

export function MushafPageImage({
  pageNumber,
  verseBounds,
  onVerseSelect,
}: MushafPageImageProps) {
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
            const yStart = TEXT_TOP_PCT + (v.lineStart - minLine) * linePct;
            const yEnd = TEXT_TOP_PCT + (v.lineEnd - minLine + 1) * linePct;
            const height = yEnd - yStart;

            return (
              <rect
                key={v.verseKey}
                x="1%"
                y={`${yStart}%`}
                width="98%"
                height={`${height}%`}
                fill="transparent"
                stroke="transparent"
                role="button"
                aria-label={`Select verse ${v.verseKey}`}
                tabIndex={0}
                onClick={() => onVerseSelect(v.verseKey)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') onVerseSelect(v.verseKey);
                }}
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
