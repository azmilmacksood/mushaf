import { useRef, useState, useCallback, useEffect } from 'react';
import { POPULAR_RECITERS, AI_TIER_INFO, RECITATION_ACCURACY_PROFILES, VERSE_PAUSE_OPTIONS } from '../hooks/useSettings';
import type { AppSettings, AiMode, RecitationAccuracy, ThemeMode, ViewMode, VersePause } from '../hooks/useSettings';
import { DrawerCloseButton } from './DrawerCloseButton';

interface SettingsPanelProps {
  settings: AppSettings;
  onUpdate: (updates: Partial<AppSettings>) => void;
  onClose: () => void;
}

function OfflineDownloadButton({ translationId }: { translationId: number }) {
  const storageKey = `quranOfflineDownloaded:${translationId}`;
  const progressKey = `quranOfflineProgress:${translationId}`;
  const abortRef = useRef<AbortController | null>(null);
  const requestedActionRef = useRef<'pause' | 'cancel' | null>(null);
  const generationRef = useRef(0);
  const [status, setStatus] = useState<'idle' | 'confirming' | 'downloading' | 'paused' | 'done' | 'error'>('idle');
  const [nextPage, setNextPage] = useState(1);
  const progress = Math.round(((nextPage - 1) / 604) * 100);

  useEffect(() => {
    generationRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    requestedActionRef.current = null;

    try {
      if (localStorage.getItem(storageKey) === '1') {
        setStatus('done');
        setNextPage(605);
        return;
      }

      const savedPage = Number(localStorage.getItem(progressKey));
      if (Number.isInteger(savedPage) && savedPage > 1 && savedPage <= 604) {
        setNextPage(savedPage);
        setStatus('paused');
      } else {
        setNextPage(1);
        setStatus('idle');
      }
    } catch {
      setNextPage(1);
      setStatus('idle');
    }

    return () => {
      generationRef.current += 1;
      if (abortRef.current) {
        requestedActionRef.current = 'pause';
        abortRef.current.abort();
        abortRef.current = null;
      }
    };
  }, [progressKey, storageKey]);

  const runDownload = useCallback(async () => {
    const generation = generationRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    requestedActionRef.current = null;
    setStatus('downloading');

    try {
      for (let page = nextPage; page <= 604; page++) {
        const urls = [
          `https://api.quran.com/api/v4/verses/by_page/${page}?fields=text_uthmani,verse_key`,
          `https://api.quran.com/api/v4/quran/translations/${translationId}?page_number=${page}`,
          `https://api.quran.com/api/v4/verses/by_page/${page}?language=en&words=true&word_fields=text_uthmani,translation&fields=verse_key&per_page=50`,
        ];
        const responses = await Promise.all(urls.map(url => fetch(url, { signal: controller.signal })));
        const failedResponse = responses.find(response => !response.ok);
        if (failedResponse) {
          throw new Error(`Offline resource request failed with ${failedResponse.status}`);
        }

        const upcomingPage = page + 1;
        try { localStorage.setItem(progressKey, String(upcomingPage)); } catch { /* ignore storage errors */ }
        if (generationRef.current === generation) setNextPage(upcomingPage);
      }

      try {
        localStorage.setItem(storageKey, '1');
        localStorage.removeItem(progressKey);
      } catch { /* ignore storage errors */ }
      if (generationRef.current === generation) {
        setStatus('done');
        setNextPage(605);
      }
    } catch {
      if (generationRef.current !== generation) return;
      const requestedAction = requestedActionRef.current;
      if (requestedAction === 'cancel') {
        try { localStorage.removeItem(progressKey); } catch { /* ignore storage errors */ }
        setNextPage(1);
        setStatus('idle');
      } else if (requestedAction === 'pause' || controller.signal.aborted) {
        setStatus('paused');
      } else {
        setStatus('error');
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      if (generationRef.current === generation) requestedActionRef.current = null;
    }
  }, [nextPage, progressKey, storageKey, translationId]);

  const handlePause = useCallback(() => {
    requestedActionRef.current = 'pause';
    abortRef.current?.abort();
  }, []);

  const handleCancel = useCallback(() => {
    requestedActionRef.current = 'cancel';
    if (abortRef.current) {
      abortRef.current.abort();
      return;
    }
    try { localStorage.removeItem(progressKey); } catch { /* ignore storage errors */ }
    setNextPage(1);
    setStatus('idle');
  }, [progressKey]);

  return (
    <div className="space-y-3">
      <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">
        Download all Quran text, word-by-word tooltips, and your selected translation for offline reading.
      </p>
      {status === 'confirming' ? (
        <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 p-3 space-y-3">
          <p className="text-xs leading-relaxed text-amber-900 dark:text-amber-200">
            This downloads 604 pages using 1,812 requests and may use significant data and device storage. Wi-Fi is recommended. You can pause and resume at any time.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setStatus('idle')}
              className="min-h-[44px] rounded-xl border border-gray-300 dark:border-stone-600 text-sm font-medium text-gray-700 dark:text-gray-200"
            >
              Not now
            </button>
            <button
              type="button"
              onClick={runDownload}
              className="min-h-[44px] rounded-xl bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Download
            </button>
          </div>
        </div>
      ) : status === 'downloading' ? (
        <div className="space-y-2">
          <div className="w-full h-2 bg-gray-200 dark:bg-stone-700 rounded-full overflow-hidden">
            <div
              className="h-full bg-emerald-500 rounded-full transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="text-xs text-emerald-600 dark:text-emerald-400 text-center">
            Downloading page {Math.min(nextPage, 604)} of 604... {progress}%
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handlePause}
              className="min-h-[44px] rounded-xl border border-amber-400 text-sm font-semibold text-amber-700 dark:text-amber-300"
            >
              Pause
            </button>
            <button
              type="button"
              onClick={handleCancel}
              className="min-h-[44px] rounded-xl border border-red-300 text-sm font-semibold text-red-600 dark:text-red-400"
            >
              Cancel
            </button>
          </div>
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
      ) : status === 'paused' || status === 'error' ? (
        <div className="space-y-2">
          <div className="w-full h-2 bg-gray-200 dark:bg-stone-700 rounded-full overflow-hidden">
            <div className="h-full bg-amber-500 rounded-full" style={{ width: `${progress}%` }} />
          </div>
          <p className={`text-xs text-center ${status === 'error' ? 'text-red-500' : 'text-amber-700 dark:text-amber-300'}`}>
            {status === 'error'
              ? `Download stopped at page ${nextPage}. Check your connection and resume.`
              : `Paused at page ${nextPage} of 604 (${progress}%).`}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={runDownload}
              className="min-h-[44px] rounded-xl bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              Resume
            </button>
            <button
              type="button"
              onClick={handleCancel}
              className="min-h-[44px] rounded-xl border border-red-300 text-sm font-semibold text-red-600 dark:text-red-400"
            >
              Reset
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setStatus('confirming')}
          className="w-full min-h-[44px] px-4 rounded-xl border-2 border-emerald-500 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 text-sm font-medium hover:bg-emerald-100 dark:hover:bg-emerald-900/30 transition-colors"
        >
          Download for Offline
        </button>
      )}
    </div>
  );
}

export function SettingsPanel({ settings, onUpdate, onClose }: SettingsPanelProps) {
  return (
    <div className="fixed inset-0 z-50" data-settings-panel>
      <button
        type="button"
        className="absolute inset-0 hidden bg-black/35 backdrop-blur-[1px] md:block"
        onClick={onClose}
        aria-label="Dismiss settings"
      />
      <aside
        data-settings-drawer
        className="absolute inset-0 flex min-h-0 flex-col overflow-hidden bg-stone-100 shadow-2xl dark:bg-stone-900 md:left-auto md:w-[min(620px,92vw)] md:border-l md:border-gray-200 md:dark:border-stone-700"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-gray-200 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top,0px))] dark:border-stone-700">
          <h2 id="settings-title" className="text-lg font-bold text-emerald-700 dark:text-emerald-300">Settings</h2>
          <div className="flex items-center gap-1">
            <DrawerCloseButton label="Close settings" onClick={onClose} />
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-4 scrollbar-hide">

          {/* ─── Read ─── */}
          <section data-settings-section="read">
            <label className="block text-sm font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500 mb-3">
              Read
            </label>
            <div className="space-y-4">
              {/* Reading Mode */}
              <div>
                <label className="block text-base font-medium text-gray-700 dark:text-gray-300 mb-2">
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
                          'flex-1 min-h-[44px] flex items-center justify-center px-2 rounded-xl border-2 text-sm font-medium transition-all',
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

              <div>
                <label className="block text-base font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Appearance
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    { value: 'system' as ThemeMode, label: 'System' },
                    { value: 'light' as ThemeMode, label: 'Light' },
                    { value: 'dark' as ThemeMode, label: 'Dark' },
                  ]).map(option => {
                    const selected = settings.theme === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => onUpdate({ theme: option.value })}
                        className={[
                          'min-h-[44px] rounded-xl border-2 px-2 text-sm font-medium transition-all',
                          selected
                            ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400'
                            : 'border-gray-200 dark:border-stone-600 text-gray-600 dark:text-gray-400 hover:border-gray-300 dark:hover:border-stone-500',
                        ].join(' ')}
                        aria-pressed={selected}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs leading-relaxed text-gray-400 dark:text-gray-500 mt-1.5">
                  System follows your device. Light and Dark override the device appearance.
                </p>
              </div>

              <div className="flex items-center justify-between gap-4" data-setting="always-highlight-navigation-labels">
                <div>
                  <label className="block text-base font-medium text-gray-700 dark:text-gray-300">
                    Always highlight Surah &amp; Juz
                  </label>
                  <p className="mt-1 text-xs leading-relaxed text-gray-400 dark:text-gray-500">
                    Keep both navigation labels glowing instead of fading after interaction.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.alwaysHighlightNavigationLabels}
                  aria-label="Always highlight Surah and Juz"
                  onClick={() => onUpdate({ alwaysHighlightNavigationLabels: !settings.alwaysHighlightNavigationLabels })}
                  className="inline-flex h-11 w-[52px] shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-gray-100 dark:hover:bg-stone-800"
                >
                  <span
                    className={[
                      'relative inline-flex h-6 w-11 items-center rounded-full transition-colors',
                      settings.alwaysHighlightNavigationLabels ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-stone-600',
                    ].join(' ')}
                  >
                    <span
                      className={[
                        'inline-block h-4 w-4 transform rounded-full bg-white transition-transform',
                        settings.alwaysHighlightNavigationLabels ? 'translate-x-6' : 'translate-x-1',
                      ].join(' ')}
                    />
                  </span>
                </button>
              </div>
            </div>
          </section>

          {/* ─── Listen ─── */}
          <section>
            <label className="block text-sm font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500 mb-3">
              Listen
            </label>
            <div className="space-y-4">
              {/* Reciter */}
              <div>
                <label htmlFor="reciter-select" className="block text-base font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Reciter
                </label>
                <select
                  id="reciter-select"
                  value={settings.reciterId}
                  onChange={e => {
                    const id = Number(e.target.value);
                    const reciter = POPULAR_RECITERS.find(r => r.id === id);
                    onUpdate({ reciterId: id, reciterName: reciter?.name ?? '' });
                  }}
                  className="w-full min-h-[44px] rounded-lg border border-gray-300 dark:border-stone-600 bg-stone-100 dark:bg-stone-700 px-3 text-base font-sans text-gray-800 dark:text-gray-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {POPULAR_RECITERS.map(r => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              </div>

              {/* Verse Repeat */}
              <div>
                <label className="block text-base font-medium text-gray-700 dark:text-gray-300 mb-2">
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
                          'flex-1 min-h-[44px] flex items-center justify-center px-2 rounded-xl border-2 text-sm font-medium transition-all',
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
                <p className="text-xs leading-relaxed text-gray-400 dark:text-gray-500 mt-1.5">
                  Number of times each verse is played before moving to the next
                </p>
              </div>

              {/* Verse Pause */}
              <div>
                <label className="block text-base font-medium text-gray-700 dark:text-gray-300 mb-2">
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
                          'flex-1 min-h-[44px] flex items-center justify-center px-1 rounded-xl border-2 text-sm font-medium transition-all',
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
                <p className="text-xs leading-relaxed text-gray-400 dark:text-gray-500 mt-1.5">
                  {VERSE_PAUSE_OPTIONS[settings.versePause].description}
                </p>
              </div>

              {/* Word-by-Word Tooltip */}
              <div className="flex items-center justify-between">
                <div>
                  <label className="block text-base font-medium text-gray-700 dark:text-gray-300">
                    Word-by-Word Tooltip
                  </label>
                  <p className="text-xs leading-relaxed text-gray-400 dark:text-gray-500 mt-0.5">
                    Show English meaning above the active word during playback
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdate({ showWordTooltip: !settings.showWordTooltip })}
                  className="inline-flex h-11 w-[52px] shrink-0 items-center justify-center rounded-xl hover:bg-gray-100 dark:hover:bg-stone-800 transition-colors"
                  role="switch"
                  aria-checked={settings.showWordTooltip}
                  aria-label="Show word-by-word tooltip"
                >
                  <span
                    className={[
                      'relative inline-flex h-6 w-11 items-center rounded-full transition-colors',
                      settings.showWordTooltip ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-stone-600',
                    ].join(' ')}
                  >
                    <span className={[
                      'inline-block h-4 w-4 transform rounded-full bg-white transition-transform',
                      settings.showWordTooltip ? 'translate-x-6' : 'translate-x-1',
                    ].join(' ')} />
                  </span>
                </button>
              </div>
            </div>
          </section>

          {/* ─── Study ─── */}
          <section>
            <label className="block text-sm font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500 mb-3">
              Study
            </label>
            <div className="space-y-4">
              {/* AI Mode */}
              <div>
                <label className="block text-base font-medium text-gray-700 dark:text-gray-300 mb-2">
                  AI Mode
                </label>
                <div className="flex gap-2">
                  {(Object.keys(AI_TIER_INFO) as AiMode[]).map(t => {
                    const info = AI_TIER_INFO[t];
                    const selected = settings.aiTier === t;
                    return (
                      <button
                        key={t}
                        onClick={() => onUpdate({ aiTier: t })}
                        className={[
                          'flex-1 min-h-[44px] flex flex-col items-center justify-center py-2 px-1 rounded-xl border-2 text-sm font-medium transition-all',
                          selected
                            ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400'
                            : 'border-gray-200 dark:border-stone-600 text-gray-600 dark:text-gray-400 hover:border-gray-300 dark:hover:border-stone-500',
                        ].join(' ')}
                      >
                        <span className="font-semibold">{info.label}</span>
                        <span className="text-xs opacity-70 mt-0.5">{info.limit}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs leading-relaxed text-gray-400 dark:text-gray-500 mt-1.5">
                  {AI_TIER_INFO[settings.aiTier].description}
                </p>
              </div>
            </div>
          </section>

          {/* ─── Experimental Features ─── */}
          <section>
            <label className="block text-sm font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500 mb-3">
              Experimental Features
            </label>
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <label className="block text-base font-medium text-gray-700 dark:text-gray-300">
                    Enable Experimental Features
                  </label>
                  <p className="text-xs leading-relaxed text-gray-400 dark:text-gray-500 mt-0.5">
                    Show the recitation-practice button and controls.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdate({ experimentalFeaturesEnabled: !settings.experimentalFeaturesEnabled })}
                  className="inline-flex h-11 w-[52px] shrink-0 items-center justify-center rounded-xl hover:bg-gray-100 dark:hover:bg-stone-800 transition-colors"
                  role="switch"
                  aria-checked={settings.experimentalFeaturesEnabled}
                  aria-label="Enable experimental features"
                >
                  <span className={[
                    'relative inline-flex h-6 w-11 items-center rounded-full transition-colors',
                    settings.experimentalFeaturesEnabled ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-stone-600',
                  ].join(' ')}>
                    <span className={[
                      'inline-block h-4 w-4 transform rounded-full bg-white transition-transform',
                      settings.experimentalFeaturesEnabled ? 'translate-x-6' : 'translate-x-1',
                    ].join(' ')} />
                  </span>
                </button>
              </div>

              {settings.experimentalFeaturesEnabled && (
                <div className="space-y-4 rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 p-4">
                  <div>
                    <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">Recite</p>
                    <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400 mt-1">
                      Practice aloud with live word-by-word guidance.
                    </p>
                  </div>
              {/* Your Recitation Level */}
              <div>
                <label className="block text-base font-medium text-gray-700 dark:text-gray-300 mb-2">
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
                          'flex-1 min-h-[44px] flex flex-col items-center justify-center px-1 rounded-xl border-2 text-sm font-medium transition-all',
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
                <p className="text-xs leading-relaxed text-gray-400 dark:text-gray-500 mt-1.5">
                  {RECITATION_ACCURACY_PROFILES[settings.recitationAccuracy].description}
                </p>
              </div>

              {/* Hide Verses */}
              <div className="flex items-center justify-between">
                <div>
                  <label className="block text-base font-medium text-gray-700 dark:text-gray-300">
                    Hide Verses in Recite Mode
                  </label>
                  <p className="text-xs leading-relaxed text-gray-400 dark:text-gray-500 mt-0.5">
                    Tap anywhere once to hide or reveal during recitation.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdate({ reciteHideVersesDefault: !settings.reciteHideVersesDefault })}
                  className="inline-flex h-11 w-[52px] shrink-0 items-center justify-center rounded-xl hover:bg-gray-100 dark:hover:bg-stone-800 transition-colors"
                  role="switch"
                  aria-checked={settings.reciteHideVersesDefault}
                  aria-label="Hide verses in recite mode"
                >
                  <span
                    className={[
                      'relative inline-flex h-6 w-11 items-center rounded-full transition-colors',
                      settings.reciteHideVersesDefault ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-stone-600',
                    ].join(' ')}
                  >
                    <span className={[
                      'inline-block h-4 w-4 transform rounded-full bg-white transition-transform',
                      settings.reciteHideVersesDefault ? 'translate-x-6' : 'translate-x-1',
                    ].join(' ')} />
                  </span>
                </button>
              </div>

              {/* Accuracy Colors (Experimental) */}
              <div className="flex items-center justify-between">
                <div>
                  <label className="block text-base font-medium text-gray-700 dark:text-gray-300">
                    Accuracy Colors (Experimental)
                  </label>
                  <p className="text-xs leading-relaxed text-gray-400 dark:text-gray-500 mt-0.5">
                    Color recited words by accuracy
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onUpdate({ showAccuracyColors: !settings.showAccuracyColors })}
                  className="inline-flex h-11 w-[52px] shrink-0 items-center justify-center rounded-xl hover:bg-gray-100 dark:hover:bg-stone-800 transition-colors"
                  role="switch"
                  aria-checked={settings.showAccuracyColors}
                  aria-label="Show experimental accuracy colors"
                >
                  <span
                    className={[
                      'relative inline-flex h-6 w-11 items-center rounded-full transition-colors',
                      settings.showAccuracyColors ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-stone-600',
                    ].join(' ')}
                  >
                    <span className={[
                      'inline-block h-4 w-4 transform rounded-full bg-white transition-transform',
                      settings.showAccuracyColors ? 'translate-x-6' : 'translate-x-1',
                    ].join(' ')} />
                  </span>
                </button>
              </div>
                </div>
              )}
            </div>
          </section>

          {/* ─── Offline ─── */}
          <section>
            <label className="block text-sm font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500 mb-3">
              Offline Reading
            </label>
            <OfflineDownloadButton translationId={settings.translationId} />
          </section>

        </div>

        {/* Footer */}
        <div className="shrink-0 border-t border-gray-200 px-5 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] pt-3 dark:border-stone-700">
          <p className="text-xs text-gray-400 dark:text-gray-500 text-center">
            Settings are saved automatically
          </p>
        </div>
      </aside>
    </div>
  );
}
