import { FAMOUS_RECITERS } from '../api/quran';
import type { AudioStatus } from '../hooks/useAudioPlayer';

interface AudioBarProps {
  status: AudioStatus;
  activeVerseKey: string | null;
  reciterId: number;
  collapsed: boolean;
  onReciterChange: (id: number) => void;
  onPlayAll: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onToggleCollapse: () => void;
}

export function AudioBar({
  status,
  activeVerseKey,
  reciterId,
  collapsed,
  onReciterChange,
  onPlayAll,
  onPause,
  onResume,
  onStop,
  onToggleCollapse,
}: AudioBarProps) {
  const isPlaying = status === 'playing';
  const isPaused = status === 'paused';
  const isLoading = status === 'loading';

  // Collapsed strip — same style as side panels
  if (collapsed) {
    return (
      <div
        className="bg-emerald-800 text-white px-4 py-1.5 flex items-center justify-center gap-2 shrink-0 cursor-pointer hover:bg-emerald-700 transition-colors"
        onClick={onToggleCollapse}
        title="Expand Recitation controls"
        dir="ltr"
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
          <path fillRule="evenodd" d="M14.77 12.79a.75.75 0 01-1.06-.02L10 8.832 6.29 12.77a.75.75 0 11-1.08-1.04l4.25-4.5a.75.75 0 011.08 0l4.25 4.5a.75.75 0 01-.02 1.06z" clipRule="evenodd" />
        </svg>
        <span className="text-emerald-200 text-xs font-medium">Recitation</span>
        {isPlaying && (
          <span className="flex gap-0.5 ml-1">
            {[1,2,3].map((i) => (
              <span key={i} className="w-0.5 bg-emerald-300 rounded-full animate-pulse" style={{ height: `${6 + i * 2}px`, animationDelay: `${i * 0.15}s` }} />
            ))}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="shrink-0" dir="ltr">
      {/* Collapsible header — click to collapse, matching side panel headers */}
      <div
        className="bg-emerald-800 text-white px-4 py-1.5 flex items-center justify-between cursor-pointer hover:bg-emerald-700 transition-colors"
        onClick={onToggleCollapse}
      >
        <span className="text-xs font-semibold tracking-wide text-emerald-100">Recitation</span>
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 text-emerald-200">
          <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
        </svg>
      </div>

      {/* Controls */}
      <div className="bg-emerald-900 text-white px-4 py-2.5 flex items-center gap-3">
        {/* Play/Pause/Stop */}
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
                className="p-2 rounded-full bg-red-700 hover:bg-red-600 transition-colors"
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
                isLoading ? 'bg-emerald-800 cursor-wait' : 'bg-emerald-600 hover:bg-emerald-500',
              ].join(' ')}
              title="Play page recitation"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                <path d="M6.3 2.84A1.5 1.5 0 004 4.11v11.78a1.5 1.5 0 002.3 1.27l9.344-5.891a1.5 1.5 0 000-2.538L6.3 2.84z" />
              </svg>
            </button>
          )}
        </div>

        {/* Now playing */}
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
              <span className="text-sm text-emerald-200 truncate">
                Now playing: <span className="text-emerald-300 font-medium">{activeVerseKey}</span>
              </span>
            </div>
          ) : (
            <span className="text-xs text-emerald-400/60">
              {isLoading ? 'Loading audio…' : 'Select a verse or press play'}
            </span>
          )}
        </div>

        {/* Reciter selector */}
        <div className="flex items-center gap-2 shrink-0">
          <label className="text-xs text-emerald-300/70 hidden sm:block">Reciter:</label>
          <select
            value={reciterId}
            onChange={(e) => onReciterChange(Number(e.target.value))}
            className="text-xs bg-emerald-950 border border-emerald-700 text-emerald-100 rounded px-2 py-1.5 max-w-48 focus:outline-none focus:ring-1 focus:ring-emerald-400"
          >
            {FAMOUS_RECITERS.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}{r.style ? ` (${r.style})` : ''}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}
