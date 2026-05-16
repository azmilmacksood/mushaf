import { useRef } from 'react';
import { POPULAR_RECITERS, AI_TIER_INFO } from '../hooks/useSettings';
import type { AppSettings, AiTier, SwipeDirection } from '../hooks/useSettings';

interface SettingsPanelProps {
  settings: AppSettings;
  onUpdate: (updates: Partial<AppSettings>) => void;
  onClose: () => void;
}

export function SettingsPanel({ settings, onUpdate, onClose }: SettingsPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  return (
    <div className="fixed inset-0 z-50 flex items-end lg:items-center justify-center max-lg:bg-stone-100 max-lg:dark:bg-stone-900 lg:bg-black/40" onClick={onClose}>
      <div
        ref={panelRef}
        className="bg-stone-100 dark:bg-stone-900 lg:rounded-2xl shadow-2xl w-full lg:w-[90vw] lg:max-w-md overflow-y-auto max-lg:h-full"
        onClick={e => e.stopPropagation()}
        style={{ maxHeight: window.matchMedia('(min-width: 1024px)').matches ? '85dvh' : undefined }}
      >
        {/* Close button (mobile full-screen) */}
        <div className="lg:hidden flex justify-end px-3 pt-[max(0.5rem,env(safe-area-inset-top,0px))] shrink-0">
          <button onClick={onClose} className="p-3 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-stone-700 focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none transition-colors" aria-label="Close">
            <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="flex items-center justify-between px-5 py-4 max-lg:pt-1 border-b border-gray-200 dark:border-stone-700">
          <h2 className="text-lg font-semibold text-gray-800 dark:text-gray-100">Settings</h2>
          <button
            onClick={onClose}
            className="p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-gray-100 dark:hover:bg-stone-700 focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:outline-none transition-colors max-lg:hidden"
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
              className="w-full rounded-lg border border-gray-300 dark:border-stone-600 bg-stone-100 dark:bg-stone-700 px-3 py-2.5 text-sm font-sans text-gray-800 dark:text-gray-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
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
