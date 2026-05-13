import { useCallback, useRef, useState, useEffect } from 'react';
import { POPULAR_RECITERS, AI_TIER_INFO } from '../hooks/useSettings';
import type { AppSettings, AiTier, SwipeDirection } from '../hooks/useSettings';
import { getFontCacheProgress, precacheAllFonts, type FontCacheProgress } from '../utils/fontPrecache';

interface SettingsPanelProps {
  settings: AppSettings;
  onUpdate: (updates: Partial<AppSettings>) => void;
  onClose: () => void;
}

export function SettingsPanel({ settings, onUpdate, onClose }: SettingsPanelProps) {
  // Bottom sheet drag-to-resize (mobile)
  const [sheetHeight, setSheetHeight] = useState<number | null>(null);
  const dragRef = useRef<{ startY: number; startH: number } | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Font cache progress
  const [fontProgress, setFontProgress] = useState<FontCacheProgress>(getFontCacheProgress);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    setFontProgress(getFontCacheProgress());
  }, []);

  const handleDownloadFonts = useCallback(() => {
    setDownloading(true);
    precacheAllFonts((p) => setFontProgress(p))
      .finally(() => setDownloading(false));
  }, []);

  const onDragStart = useCallback((e: React.TouchEvent) => {
    const h = panelRef.current?.getBoundingClientRect().height ?? window.innerHeight * 0.85;
    dragRef.current = { startY: e.touches[0].clientY, startH: h };
    if (panelRef.current) panelRef.current.style.transition = 'none';
  }, []);

  const onDragMove = useCallback((e: React.TouchEvent) => {
    if (!dragRef.current) return;
    const dy = e.touches[0].clientY - dragRef.current.startY;
    const newH = Math.max(120, Math.min(window.innerHeight * 0.95, dragRef.current.startH - dy));
    setSheetHeight(newH);
  }, []);

  const onDragEnd = useCallback((e: React.TouchEvent) => {
    if (!dragRef.current) return;
    if (panelRef.current) panelRef.current.style.transition = '';
    const dy = e.changedTouches[0].clientY - dragRef.current.startY;
    dragRef.current = null;
    if (dy > 100) {
      setSheetHeight(null);
      onClose();
    }
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end xl:items-center justify-center bg-black/40" onClick={onClose}>
      <div
        ref={panelRef}
        className="bg-white dark:bg-stone-800 rounded-t-2xl xl:rounded-2xl shadow-2xl w-full xl:w-[90vw] xl:max-w-md overflow-y-auto"
        onClick={e => e.stopPropagation()}
        style={sheetHeight ? { height: `${sheetHeight}px`, maxHeight: '95dvh' } : { maxHeight: '85dvh' }}
      >
        {/* Drag handle (mobile — drag to resize or dismiss) */}
        <div
          className="xl:hidden flex justify-center pt-2 pb-1 shrink-0 cursor-grab active:cursor-grabbing touch-none"
          onTouchStart={onDragStart}
          onTouchMove={onDragMove}
          onTouchEnd={onDragEnd}
        >
          <div className="w-10 h-1 rounded-full bg-gray-300 dark:bg-stone-600" />
        </div>
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 max-xl:pt-1 border-b border-gray-200 dark:border-stone-700">
          <h2 className="text-lg font-semibold text-gray-800 dark:text-gray-100">Settings</h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-stone-700 transition-colors max-xl:hidden"
            aria-label="Close settings"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5 text-gray-500 dark:text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="px-5 py-4 space-y-6">
          {/* Reciter selection */}
          <section>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Reciter
            </label>
            <select
              value={settings.reciterId}
              onChange={e => {
                const id = Number(e.target.value);
                const reciter = POPULAR_RECITERS.find(r => r.id === id);
                onUpdate({ reciterId: id, reciterName: reciter?.name ?? '' });
              }}
              className="w-full rounded-lg border border-gray-300 dark:border-stone-600 bg-white dark:bg-stone-700 px-3 py-2.5 text-sm text-gray-800 dark:text-gray-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {POPULAR_RECITERS.map(r => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </section>

          {/* Swipe direction */}
          <section>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              Page Swipe Direction
            </label>
            <div className="flex gap-2">
              {([
                { value: 'horizontal' as SwipeDirection, label: 'Sideways' },
                { value: 'vertical' as SwipeDirection, label: 'Up / Down' },
              ]).map(opt => {
                const selected = settings.swipeDirection === opt.value;
                return (
                  <button
                    key={opt.value}
                    onClick={() => onUpdate({ swipeDirection: opt.value })}
                    className={[
                      'flex-1 flex items-center justify-center py-2.5 rounded-xl border-2 text-sm font-medium transition-all',
                      selected
                        ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400'
                        : 'border-gray-200 dark:border-stone-600 text-gray-600 dark:text-gray-400 hover:border-gray-300 dark:hover:border-stone-500',
                    ].join(' ')}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* AI Tier selection */}
          <section>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              AI Response Quality
            </label>
            <div className="space-y-2">
              {(Object.keys(AI_TIER_INFO) as AiTier[]).map(tier => {
                const info = AI_TIER_INFO[tier];
                const selected = settings.aiTier === tier;
                return (
                  <button
                    key={tier}
                    onClick={() => onUpdate({ aiTier: tier })}
                    className={[
                      'w-full flex items-start gap-3 p-3 rounded-xl border-2 transition-all text-left',
                      selected
                        ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/20'
                        : 'border-gray-200 dark:border-stone-600 hover:border-gray-300 dark:hover:border-stone-500',
                    ].join(' ')}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={[
                          'text-sm font-semibold',
                          selected ? 'text-emerald-700 dark:text-emerald-400' : 'text-gray-800 dark:text-gray-200'
                        ].join(' ')}>
                          {info.label}
                        </span>
                        <span className="text-xs px-1.5 py-0.5 rounded-full bg-gray-100 dark:bg-stone-700 text-gray-500 dark:text-gray-400">
                          {info.limit}
                        </span>
                      </div>
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{info.description}</p>
                    </div>
                    {selected && (
                      <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* Offline Fonts */}
        <div className="px-5 py-4 border-t border-gray-200 dark:border-stone-700">
          <section>
            <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">Offline Fonts</h3>
            <div className="flex items-center gap-3">
              <div className="flex-1">
                <div className="w-full h-2 bg-gray-200 dark:bg-stone-700 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                    style={{ width: `${Math.round((fontProgress.cached / fontProgress.total) * 100)}%` }}
                  />
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  {fontProgress.done
                    ? '✓ All 604 pages cached for offline use'
                    : `${fontProgress.cached} / ${fontProgress.total} pages cached`}
                </p>
              </div>
              {!fontProgress.done && (
                <button
                  onClick={handleDownloadFonts}
                  disabled={downloading}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 disabled:opacity-50"
                >
                  {downloading ? 'Downloading…' : 'Download All'}
                </button>
              )}
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-gray-200 dark:border-stone-700">
          <p className="text-xs text-gray-400 dark:text-gray-500 text-center">
            Settings are saved automatically
          </p>
        </div>
      </div>
    </div>
  );
}
