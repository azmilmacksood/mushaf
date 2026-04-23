import { useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useSurah } from '../hooks/useQuran';
import { useRecitation, RecitationProvider } from '../context/RecitationContext';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { VerseCard } from './VerseCard';
import { MicButton } from './MicButton';

const BISMILLAH = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ';

function RecitationPageInner({ surahNumber }: { surahNumber: number }) {
  const navigate = useNavigate();
  const { data, loading, error } = useSurah(surahNumber);
  const { state, loadAyahs, handleSpokenWord, reset, revealWordManually, globalIndex } =
    useRecitation();

  const { status, start, stop } = useSpeechRecognition({
    onWord: handleSpokenWord,
  });

  // Load ayahs when data arrives
  useEffect(() => {
    if (data) loadAyahs(data.ayahs);
  }, [data, loadAyahs]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="w-10 h-10 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-red-500">{error ?? 'Unknown error'}</p>
      </div>
    );
  }

  const showBismillah = surahNumber !== 9 && surahNumber !== 1;
  const revealedCount = state.verses.reduce(
    (acc, v) => acc + v.words.filter((w) => w.revealed).length,
    0
  );

  // Which verse is currently active (has the next expected word)?
  let activeVerseIdx = 0;
  let wordSoFar = 0;
  for (let i = 0; i < state.verses.length; i++) {
    if (wordSoFar + state.verses[i].words.length > state.expectedWordIndex) {
      activeVerseIdx = i;
      break;
    }
    wordSoFar += state.verses[i].words.length;
  }

  return (
    <div className="min-h-screen bg-amber-50 pb-28">
      {/* Header */}
      <div className="bg-emerald-800 text-white py-4 px-4 shadow-md" dir="ltr">
        <div className="max-w-3xl mx-auto flex items-center justify-between">
          <button
            onClick={() => { stop(); navigate('/'); }}
            className="text-emerald-200 hover:text-white transition-colors"
          >
            ← Back
          </button>
          <div className="text-center">
            <div className="text-lg font-arabic" dir="rtl">{data.meta.name}</div>
            <div className="text-xs text-emerald-200">
              {data.meta.englishName} · {data.meta.numberOfAyahs} verses
            </div>
          </div>
          <button
            onClick={reset}
            className="text-emerald-200 hover:text-white transition-colors text-sm"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Browser support warning */}
      {status === 'unsupported' && (
        <div className="bg-orange-100 border-b border-orange-300 text-orange-800 text-sm px-4 py-2 text-center" dir="ltr">
          ⚠️ Speech recognition is not supported in your browser. Please use Chrome or Edge. You can still tap words to reveal them manually.
        </div>
      )}

      {/* Progress bar */}
      <div className="max-w-3xl mx-auto px-4 pt-4 pb-2" dir="ltr">
        <div className="flex items-center justify-between text-xs text-gray-500 mb-1">
          <span>Words revealed: {revealedCount} / {state.totalWords}</span>
          <span>
            Verse {Math.min(activeVerseIdx + 1, data.meta.numberOfAyahs)} of{' '}
            {data.meta.numberOfAyahs}
          </span>
        </div>
        <div className="h-1.5 bg-gray-200 rounded-full overflow-hidden">
          <div
            className="h-full bg-emerald-500 transition-all duration-500"
            style={{ width: `${state.totalWords ? (revealedCount / state.totalWords) * 100 : 0}%` }}
          />
        </div>
      </div>

      {/* Quran text */}
      <div className="max-w-3xl mx-auto px-4 py-6">
        {/* Bismillah */}
        {showBismillah && (
          <p className="text-center font-arabic text-2xl text-emerald-900 mb-8 tracking-wide">
            {BISMILLAH}
          </p>
        )}

        {state.verses.map((verse, verseIdx) => (
          <VerseCard
            key={verse.ayah.number}
            verse={verse}
            verseIdx={verseIdx}
            expectedGlobalIndex={state.expectedWordIndex}
            globalIndex={globalIndex}
            onWordClick={revealWordManually}
          />
        ))}

        {/* Completion message */}
        {revealedCount > 0 && revealedCount === state.totalWords && (
          <div className="text-center py-8 text-emerald-700 font-semibold text-lg animate-bounce">
            🎉 Surah Complete!
          </div>
        )}
      </div>

      <MicButton status={status} onStart={start} onStop={stop} />
    </div>
  );
}

export function RecitationPage() {
  const { surahNumber } = useParams<{ surahNumber: string }>();
  const num = parseInt(surahNumber ?? '1', 10);

  return (
    <RecitationProvider>
      <RecitationPageInner surahNumber={num} />
    </RecitationProvider>
  );
}
