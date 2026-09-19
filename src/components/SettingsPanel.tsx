import { useRef, useState, useCallback, useEffect } from 'react';
import { POPULAR_RECITERS, AI_TIER_INFO, RECITATION_ACCURACY_PROFILES, VERSE_PAUSE_OPTIONS } from '../hooks/useSettings';
import type { AppSettings, AiTier, RecitationAccuracy, ThemeMode, ViewMode, VersePause } from '../hooks/useSettings';

interface SettingsPanelProps {
  settings: AppSettings;
  onUpdate: (updates: Partial<AppSettings>) => void;
  onClose: () => void;
}

function OfflineDownloadButton({ translationId }: { translationId: number }) {
  const storageKey = `quranOfflineDownloaded:${translationId}`;
  const [status, setStatus] = useState<'idle' | 'downloading' | 'done' | 'error'>(() => {
    try { return localStorage.getItem(storageKey) === '1' ? 'done' : 'idle'; } catch { return 'idle'; }
  });
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    try { setStatus(localStorage.getItem(storageKey) === '1' ? 'done' : 'idle'); } catch { setStatus('idle'); }
    setProgress(0);
  }, [storageKey]);

  const handleDownload = useCallback(async () => {
    setStatus('downloading');
    setProgress(0);
    const total = 604 * 3; // 604 pages × 3 (text + translation + word-by-word)
    let completed = 0;
    let failed = 0;

    const download = async (url: string) => {
      try {
        const response = await fetch(url);
        if (!response.ok) failed++;
      } catch {
        failed++;
      } finally {
        completed++;
        setProgress(Math.round((completed / total) * 100));
      }
    };

    try {
      for (let page = 1; page <= 604; page += 10) {
        const batch: Promise<void>[] = [];
        for (let p = page; p < page + 10 && p <= 604; p++) {
          batch.push(download(`https://api.quran.com/api/v4/verses/by_page/${p}?fields=text_uthmani,verse_key`));
          batch.push(download(`https://api.quran.com/api/v4/quran/translations/${translationId}?page_number=${p}`));
          batch.push(download(`https://api.quran.com/api/v4/verses/by_page/${p}?language=en&words=true&word_fields=text_uthmani,translation&fields=verse_key&per_page=50`));
        }
        await Promise.all(batch);
      }
      if (failed > 0) throw new Error(`${failed} offline resources failed to download`);
      try { localStorage.setItem(storageKey, '1'); } catch { /* ignore storage errors */ }
      setStatus('done');
    } catch {
      setStatus('error');
    }
  }, [storageKey, translationId]);

  return (
    <div className="space-y-3">
      <p className="text-[11px] text-gray-500 dark:text-gray-400">
        Download all Quran text, word-by-word tooltips, and your selected translation for offline reading.
      </p>
      {status === 'downloading' ? (
        <div className="space-y-2">
          <div className="w-full h-2 bg-gray-200 dark:bg-stone-700 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-500 rounded-full transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="text-xs text-emerald-600 dark:text-emerald-400 text-center">
            Downloading... {progress}%
          </p>
        </div>
      ) : status === 'done' ? (
        <button
          type="button"
          disabled
          className="w-full min-h-[46px] px-4 rounded-xl border-2 border-gray-300 dark:border-stone-600 bg-gray-100 dark:bg-stone-800 text-gray-500 dark:text-gray-400 flex items-center justify-center gap-2 cursor-not-allowed"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
          <span className="text-sm font-medium">Already downloaded for offline use</span>
        </button>
      ) : (
        <button
          onClick={handleDownload}
          className="w-full py-2.5 px-4 rounded-xl border-2 border-emerald-500 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 text-sm font-medium hover:bg-emerald-100 dark:hover:bg-emerald-900/30 transition-colors"
        >
          {status === 'error' ? 'Retry Download' : 'Download for Offline'}
        </button>
      )}
      {status === 'error' && (
        <p className="text-xs text-red-500">Download failed. Check your connection and try again.</p>
      )}
    </div>
  );
}

export function SettingsPanel({ settings, onUpdate, onClose }: SettingsPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  return (
    <div className="fixed inset-0 z-50 flex items-end lg:items-center justify-center max-lg:bg-stone-100 max-lg:dark:bg-stone-900 lg:bg-black/40" onClick={onClose}>
      <div
        ref={panelRef}
        className="bg-stone-100 dark:bg-stone-900 lg:rounded-2xl shadow-2xl w-full lg:w-[90vw] lg:max-w-lg overflow-y-auto scrollbar-hide max-lg:h-full"
        onClick={e => e.stopPropagation()}
        style={{ maxHeight: window.matchMedia('(min-width: 1024px)').matches ? '95dvh' : undefined }}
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

          {/* ─── Read ─── */}
          <section>
            <label className="block text-xs font-semibold text-gray-400 dark:text-gray-500 mb-3">
              Read
            </label>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Appearance
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    { value: 'light' as ThemeMode, label: 'Light' },
                    { value: 'gray' as ThemeMode, label: 'Gray' },
                    { value: 'dark' as ThemeMode, label: 'Dark' },
                  ]).map(opt => {
                    const selected = settings.theme === opt.value;
                    return (
                      <button
                        key={opt.value}
                        onClick={() => onUpdate({ theme: opt.value })}
                        className={[
                          'min-h-[44px] rounded-xl border-2 text-sm font-medium transition-all',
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
              </div>

              {/* Reading Mode */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Reading Mode
                </label>
                <div className="flex gap-2">
                  {([
                    { value: 'mushaf' as ViewMode, label: 'Mushaf View' },
                    { value: 'flowing' as ViewMode, label: 'Free Flowing' },
                  ]).map(opt => {
                    const selected = settings.viewMode === opt.value;
                    return (
                      <button
                        key={opt.value}
                        onClick={() => onUpdate({ viewMode: opt.value })}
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
              </div>
            </div>
          </section>

          {/* ─── Listen ─── */}
          <section>
            <label className="block text-xs font-semibold text-gray-400 dark:text-gray-500 mb-3">
              Listen
            </label>
            <div className="space-y-4">
              {/* Reciter */}
              <div>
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
              </div>

              {/* Verse Repeat */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Verse Repeat
                </label>
                <div className="flex gap-2">
                  {[1, 2, 3, 4, 5].map(n => {
                    const selected = settings.verseRepeat === n;
                    return (
                      <button
                        key={n}
                        onClick={() => {
                          const updates: Partial<typeof settings> = { verseRepeat: n };
                          // Auto-switch to Husary (Muallim) when entering hifz mode
                          if (n > 1 && settings.verseRepeat <= 1) {
                            updates.reciterId = 12;
                            updates.reciterName = 'Sheikh Mahmoud Khalil al-Husary (Muallim)';
                          }
                          onUpdate(updates);
                        }}
                        className={[
                          'flex-1 flex items-center justify-center py-2.5 rounded-xl border-2 text-sm font-medium transition-all',
                          selected
                            ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400'
                            : 'border-gray-200 dark:border-stone-600 text-gray-600 dark:text-gray-400 hover:border-gray-300 dark:hover:border-stone-500',
                        ].join(' ')}
                      >
                        {n}×
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-1.5">
                  Number of times each verse is played before moving to the next
                </p>
              </div>

              {/* Verse Pause */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Pause Between Verses
                </label>
                <div className="flex gap-2">
                  {(Object.keys(VERSE_PAUSE_OPTIONS) as VersePause[]).map(key => {
                    const info = VERSE_PAUSE_OPTIONS[key];
                    const selected = settings.versePause === key;
                    return (
                      <button
                        key={key}
                        onClick={() => {
                          const updates: Partial<typeof settings> = { versePause: key };
                          // Auto-switch to Husary (Muallim) when entering hifz mode
                          if (key !== 'none' && settings.versePause === 'none' && settings.verseRepeat <= 1) {
                            updates.reciterId = 12;
                            updates.reciterName = 'Sheikh Mahmoud Khalil al-Husary (Muallim)';
                          }
                          onUpdate(updates);
                        }}
                        className={[
                          'flex-1 flex items-center justify-center py-2.5 px-1 rounded-xl border-2 text-xs font-medium transition-all',
                          selected
                            ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400'
                            : 'border-gray-200 dark:border-stone-600 text-gray-600 dark:text-gray-400 hover:border-gray-300 dark:hover:border-stone-500',
                        ].join(' ')}
                      >
                        {info.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-1.5">
                  {VERSE_PAUSE_OPTIONS[settings.versePause].description}
                </p>
              </div>

              {/* Word-by-Word Tooltip */}
              <div className="flex items-center justify-between">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    Word-by-Word Tooltip
                  </label>
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-0.5">
                    Show English meaning above the active word during playback
                  </p>
                </div>
                <button
                  onClick={() => onUpdate({ showWordTooltip: !settings.showWordTooltip })}
                  className={[
                    'relative inline-flex h-6 w-11 items-center rounded-full transition-colors',
                    settings.showWordTooltip ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-stone-600',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'inline-block h-4 w-4 transform rounded-full bg-white transition-transform',
                      settings.showWordTooltip ? 'translate-x-6' : 'translate-x-1',
                    ].join(' ')}
                  />
                </button>
              </div>
            </div>
          </section>

          {/* ─── Recite ─── */}
          <section>
            <label className="block text-xs font-semibold text-gray-400 dark:text-gray-500 mb-3">
              Recite
            </label>
            <div className="space-y-4">
              {/* Your Recitation Level */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Your Recitation Level
                </label>
                <div className="flex gap-2">
                  {(Object.keys(RECITATION_ACCURACY_PROFILES) as RecitationAccuracy[]).map(level => {
                    const info = RECITATION_ACCURACY_PROFILES[level];
                    const selected = settings.recitationAccuracy === level;
                    return (
                      <button
                        key={level}
                        onClick={() => onUpdate({ recitationAccuracy: level })}
                        className={[
                          'flex-1 flex flex-col items-center justify-center py-2.5 px-1 rounded-xl border-2 text-xs font-medium transition-all',
                          selected
                            ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400'
                            : 'border-gray-200 dark:border-stone-600 text-gray-600 dark:text-gray-400 hover:border-gray-300 dark:hover:border-stone-500',
                        ].join(' ')}
                      >
                        <span className="font-semibold">{info.label}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-1.5">
                  {RECITATION_ACCURACY_PROFILES[settings.recitationAccuracy].description}
                </p>
              </div>

              {/* Hide Verses */}
              <div className="flex items-center justify-between">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    Hide Verses in Recite Mode
                  </label>
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-0.5">
                    Double-tap toggles during recitation.
                  </p>
                </div>
                <button
                  onClick={() => onUpdate({ reciteHideVersesDefault: !settings.reciteHideVersesDefault })}
                  className={[
                    'relative inline-flex h-6 w-11 items-center rounded-full transition-colors',
                    settings.reciteHideVersesDefault ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-stone-600',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'inline-block h-4 w-4 transform rounded-full bg-white transition-transform',
                      settings.reciteHideVersesDefault ? 'translate-x-6' : 'translate-x-1',
                    ].join(' ')}
                  />
                </button>
              </div>

              {/* Accuracy Colors (Experimental) */}
              <div className="flex items-center justify-between">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                    Accuracy Colors (Experimental)
                  </label>
                  <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-0.5">
                    Color recited words by accuracy
                  </p>
                </div>
                <button
                  onClick={() => onUpdate({ showAccuracyColors: !settings.showAccuracyColors })}
                  className={[
                    'relative inline-flex h-6 w-11 items-center rounded-full transition-colors',
                    settings.showAccuracyColors ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-stone-600',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'inline-block h-4 w-4 transform rounded-full bg-white transition-transform',
                      settings.showAccuracyColors ? 'translate-x-6' : 'translate-x-1',
                    ].join(' ')}
                  />
                </button>
              </div>
            </div>
          </section>

          {/* ─── Study ─── */}
          <section>
            <label className="block text-xs font-semibold text-gray-400 dark:text-gray-500 mb-3">
              Study
            </label>
            <div className="space-y-4">
              {/* AI Mode */}
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  AI Mode
                </label>
                <div className="flex gap-2">
                  {(Object.keys(AI_TIER_INFO) as AiTier[]).map(t => {
                    const info = AI_TIER_INFO[t];
                    const selected = settings.aiTier === t;
                    return (
                      <button
                        key={t}
                        onClick={() => onUpdate({ aiTier: t })}
                        className={[
                          'flex-1 flex flex-col items-center justify-center py-2.5 px-1 rounded-xl border-2 text-xs font-medium transition-all',
                          selected
                            ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400'
                            : 'border-gray-200 dark:border-stone-600 text-gray-600 dark:text-gray-400 hover:border-gray-300 dark:hover:border-stone-500',
                        ].join(' ')}
                      >
                        <span className="font-semibold">{info.label}</span>
                        <span className="text-[10px] opacity-70 mt-0.5">{info.limit}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-1.5">
                  {AI_TIER_INFO[settings.aiTier].description}
                </p>
              </div>
            </div>
          </section>

          {/* ─── Offline ─── */}
          <section>
            <label className="block text-xs font-semibold text-gray-400 dark:text-gray-500 mb-3">
              Offline Reading
            </label>
            <OfflineDownloadButton translationId={settings.translationId} />
          </section>

          {/* ─── Diagnostics ─── */}
          <div className="flex items-center justify-between">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                Show Diagnostics Logs
              </label>
              <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-0.5">
                Show recitation debug logs in the right panel
              </p>
            </div>
            <button
              onClick={() => onUpdate({ showDiagnostics: !settings.showDiagnostics })}
              className={[
                'relative inline-flex h-6 w-11 items-center rounded-full transition-colors',
                settings.showDiagnostics ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-stone-600',
              ].join(' ')}
            >
              <span
                className={[
                  'inline-block h-4 w-4 transform rounded-full bg-white transition-transform',
                  settings.showDiagnostics ? 'translate-x-6' : 'translate-x-1',
                ].join(' ')}
              />
            </button>
          </div>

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
