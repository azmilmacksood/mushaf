import { FAMOUS_RECITERS } from '../api/quran';
import type { AudioStatus } from '../hooks/useAudioPlayer';

interface AudioBarProps {
  status: AudioStatus;
  activeVerseKey: string | null;
  reciterId: number;
  onReciterChange: (id: number) => void;
  onPlayAll: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
}

export function AudioBar({
  status,
  activeVerseKey,
  reciterId,
  onReciterChange,
  onPlayAll,
  onPause,
  onResume,
  onStop,
}: AudioBarProps) {
  const isPlaying = status === 'playing';
  const isPaused = status === 'paused';
  const isLoading = status === 'loading';

  return (
    <div className="bg-gray-900 text-white px-4 py-2 flex items-center gap-3 shrink-0" dir="ltr">
      {/* Play/Pause/Stop controls */}
      <div className="flex items-center gap-1.5">
        {isPlaying || isPaused ? (
          <>
            <button
              onClick={isPlaying ? onPause : onResume}
              className="p-2 rounded-full bg-emerald-600 hover:bg-emerald-500 transition-colors"
              title={isPlaying ? 'Pause' : 'Resume'}
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                {isPlaying ? (
                  <>
                    <rect x="5" y="3" width="3.5" height="14" rx="1" />
                    <rect x="11.5" y="3" width="3.5" height="14" rx="1" />
                  </>
                ) : (
                  <path d="M6.3 2.84A1.5 1.5 0 004 4.11v11.78a1.5 1.5 0 002.3 1.27l9.344-5.891a1.5 1.5 0 000-2.538L6.3 2.84z" />
                )}
              </svg>
            </button>
            <button
              onClick={onStop}
              className="p-2 rounded-full bg-red-600 hover:bg-red-500 transition-colors"
              title="Stop"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                <rect x="4" y="4" width="12" height="12" rx="1" />
              </svg>
            </button>
          </>
        ) : (
          <button
            onClick={onPlayAll}
            disabled={isLoading}
            className={[
              'p-2 rounded-full transition-colors',
              isLoading ? 'bg-gray-600 cursor-wait' : 'bg-emerald-600 hover:bg-emerald-500',
            ].join(' ')}
            title="Play page recitation"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
              <path d="M6.3 2.84A1.5 1.5 0 004 4.11v11.78a1.5 1.5 0 002.3 1.27l9.344-5.891a1.5 1.5 0 000-2.538L6.3 2.84z" />
            </svg>
          </button>
        )}
      </div>

      {/* Now playing indicator */}
      <div className="flex-1 min-w-0">
        {activeVerseKey ? (
          <div className="flex items-center gap-2">
            {isPlaying && (
              <span className="flex gap-0.5">
                {[1,2,3].map((i) => (
                  <span key={i} className="w-0.5 bg-emerald-400 rounded-full animate-pulse" style={{ height: `${8 + i * 3}px`, animationDelay: `${i * 0.15}s` }} />
                ))}
              </span>
            )}
            <span className="text-sm text-gray-300 truncate">
              Playing: <span className="text-emerald-400 font-medium">{activeVerseKey}</span>
            </span>
          </div>
        ) : (
          <span className="text-xs text-gray-500">
            {isLoading ? 'Loading audio…' : 'Select a verse or press play'}
          </span>
        )}
      </div>

      {/* Reciter selector */}
      <div className="flex items-center gap-2 shrink-0">
        <label className="text-xs text-gray-400 hidden sm:block">Reciter:</label>
        <select
          value={reciterId}
          onChange={(e) => onReciterChange(Number(e.target.value))}
          className="text-xs bg-gray-800 border border-gray-700 text-gray-200 rounded px-2 py-1.5 max-w-48 focus:outline-none focus:ring-1 focus:ring-emerald-400"
        >
          {FAMOUS_RECITERS.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}{r.style ? ` (${r.style})` : ''}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
