import { getMushafPageImageUrl } from '../api/quran';

interface MushafPageImageProps {
  pageNumber: number;
}

export function MushafPageImage({ pageNumber }: MushafPageImageProps) {
  return (
    <div className="mushaf-image-container">
      <img
        src={getMushafPageImageUrl(pageNumber)}
        alt={`Mushaf page ${pageNumber}`}
        className="mushaf-page-img"
        draggable={false}
      />
    </div>
  );
}
