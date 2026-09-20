import { useState, useCallback, useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { useSurahList, usePageData } from './hooks/useQuran';
import { fetchVersePageNumber, fetchPageWords } from './api/quran';
import { useVerseAudioPlayer } from './hooks/useAudioPlayer';
import { useChapterAudioPlayer } from './hooks/useChapterAudioPlayer';
import { useFavorites } from './hooks/useFavorites';
import { useBookmarks } from './hooks/useBookmarks';
import { useVerseNotes } from './hooks/useVerseNotes';
import { useSettings, RECITATION_ACCURACY_PROFILES } from './hooks/useSettings';
import { useWordByWordRecitation, getWordStateKey } from './hooks/useWordByWordRecitation';
import { MushafViewer } from './components/MushafViewer';
import { MushafFlowingQcf4 } from './components/MushafFlowingQcf4';
import { UnifiedMenu } from './components/UnifiedMenu';
import type { UnifiedMenuTab } from './components/UnifiedMenu';
import { FirstRunOnboarding } from './components/FirstRunOnboarding';
import { SettingsPanel } from './components/SettingsPanel';
import './index.css';

/** Shared auto-hide timeout for verse glow and UI labels/FAB (ms) */
const UI_AUTO_HIDE_MS = 5000;
const LAYOUT_WELCOME_MIGRATION_KEY = 'quran-layout-welcome-v2-complete';

/** Debug overlay for Android speech recognition - shows logs on screen */
function ReciteDebugOverlay({ logs, active, show }: { logs: string[]; active: boolean; show: boolean }) {
  if (!show) return null;
  const isAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  if (!isAndroid) return null;
  const recentLogs = logs.length > 0 ? logs.slice(-15) : [`[waiting] active=${active}, logs=${logs.length}`];
  return (
    <div style={{
      position: 'fixed', bottom: 60, left: 4, right: 4, zIndex: 9999,
      background: 'rgba(0,0,0,0.9)', color: '#0f0', fontSize: 11,
      fontFamily: 'monospace', padding: 8, borderRadius: 6,
      maxHeight: 220, overflowY: 'auto', pointerEvents: 'none',
      border: '1px solid #0f0',
    }}>
      <div style={{ color: '#ff0', marginBottom: 4 }}>🐛 DEBUG {active ? '🎙️ ACTIVE' : '⏸️ IDLE'}</div>
      {recentLogs.map((l, i) => <div key={i} style={{ marginBottom: 1 }}>{l}</div>)}
    </div>
  );
}

function App() {
  const isPwa = window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  const { surahs, loading } = useSurahList();

  // Parse URL path for /:surah or /:surah/:verse deep links
  const [pendingDeepLink] = useState(() => {
    const path = window.location.pathname.replace(/\/$/, '');
    const match = path.match(/^\/(\d{1,3})(?:\/(\d{1,3}))?$/);
    if (match) {
      const surah = Number(match[1]);
      const verse = match[2] ? Number(match[2]) : undefined;
      if (surah >= 1 && surah <= 114) return { surah, verse };
    }
    return null;
  });

  const [currentPage, setCurrentPage] = useState(() => {
    // Deep link is resolved once surahs load; fall back to hash or localStorage
    if (pendingDeepLink) return 1; // placeholder — will be corrected in useEffect
    const hash = window.location.hash.slice(1);
    const pageMatch = hash.match(/page=(\d+)/);
    if (pageMatch) { const n = Number(pageMatch[1]); if (n >= 1 && n <= 604) return n; }
    try {
      const stored = localStorage.getItem('lastReadPage');
      if (stored) { const n = Number(stored); if (n >= 1 && n <= 604) return n; }
    } catch { /* ignore */ }
    return 1;
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuTab, setMenuTab] = useState<UnifiedMenuTab>('surah');
  const [navVersion, setNavVersion] = useState(0);
  const currentPageRef = useRef(currentPage);
  const [mushafFullscreen, setMushafFullscreen] = useState(false);
  const { favorites, toggleFavorite } = useFavorites();
  const { settings, updateSettings } = useSettings();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(() => {
    try {
      if (localStorage.getItem(LAYOUT_WELCOME_MIGRATION_KEY) !== '1') return true;
      if (localStorage.getItem('quran-onboarding-complete') === '1') return false;
      const returningUser = localStorage.getItem('quranAppSettings') || localStorage.getItem('lastReadPage');
      if (returningUser) {
        localStorage.setItem('quran-onboarding-complete', '1');
        return false;
      }
      return true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('theme-light', 'theme-gray', 'theme-dark');
    const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');
    const applyDeviceTheme = (dark: boolean) => {
      root.classList.toggle('dark', dark);
      root.style.colorScheme = dark ? 'dark' : 'light';
    };
    const applyTheme = () => {
      applyDeviceTheme(settings.theme === 'system' ? colorScheme.matches : settings.theme === 'dark');
    };
    applyTheme();
    if (settings.theme !== 'system') return;
    const handleChange = (event: MediaQueryListEvent) => applyDeviceTheme(event.matches);
    colorScheme.addEventListener('change', handleChange);
    return () => colorScheme.removeEventListener('change', handleChange);
  }, [settings.theme]);

  // Toggle landscape blocker based on view mode (only block in mushaf/page mode)
  useEffect(() => {
    const blocker = document.getElementById('landscape-blocker');
    if (blocker) {
      if (settings.viewMode === 'flowing') {
        blocker.classList.remove('landscape-blocked');
      } else {
        blocker.classList.add('landscape-blocked');
      }
    }
  }, [settings.viewMode]);

  // Resource selections
  const [translationId, setTranslationId] = useState(20);
  const reciterId = settings.reciterId;

  // Selected verse (via word click) — auto-clears after 3s
  const [selectedVerseKey, setSelectedVerseKey] = useState<string | null>(() => {
    try {
      return localStorage.getItem('lastReadVerse') || null;
    } catch { return null; }
  });
  const [verseGlowActive, setVerseGlowActive] = useState(false);
  const selectedVerseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wordByWordRef = useRef<any>(null);

  const selectVerse = useCallback((key: string | null) => {
    // During recitation, verses hidden, or audio playing, ignore taps
    if (wordByWordRef.current?.active || versesHiddenRef.current || chapterAudioPlayingRef.current) return;
    if (selectedVerseTimer.current) clearTimeout(selectedVerseTimer.current);
    setSelectedVerseKey(key);
    setVerseGlowActive(!!key);
    if (key) {
      selectedVerseTimer.current = setTimeout(() => setVerseGlowActive(false), UI_AUTO_HIDE_MS);
    }
  }, []);

  // Resolve deep link once surahs are loaded
  const deepLinkResolved = useRef(false);
  useEffect(() => {
    if (!pendingDeepLink || !surahs.length || deepLinkResolved.current) return;
    deepLinkResolved.current = true;
    const surah = surahs.find(s => s.number === pendingDeepLink.surah);
    if (!surah) return;
    if (pendingDeepLink.verse) {
      const verse = Math.min(pendingDeepLink.verse, surah.numberOfAyahs);
      const verseKey = `${surah.number}:${verse}`;
      setSelectedVerseKey(verseKey);
      fetchVersePageNumber(verseKey).then(page => setCurrentPage(page));
    } else {
      setCurrentPage(surah.pages[0]);
    }
  }, [surahs, pendingDeepLink]);

  const activeSurah = (() => {
    // Prefer selectedVerseKey for accuracy (handles shared pages)
    if (selectedVerseKey) {
      const chNum = parseInt(selectedVerseKey.split(':')[0]);
      return surahs.find(s => s.number === chNum) ?? null;
    }
    return surahs.findLast(
      (s) => currentPage >= s.pages[0] && currentPage <= s.pages[1]
    ) ?? null;
  })();

  const TOTAL_PAGES = 604;

  useEffect(() => {
    currentPageRef.current = currentPage;
  }, [currentPage]);

  const followPlaybackToPage = useCallback((page: number) => {
    if (currentPageRef.current === page) return;
    currentPageRef.current = page;
    setCurrentPage(page);
    setNavVersion((version) => version + 1);
  }, []);

  const handlePageEnd = useCallback(() => {
    followPlaybackToPage(Math.min(TOTAL_PAGES, currentPageRef.current + 1));
  }, [followPlaybackToPage]);

  const { verses, loading: dataLoading } = usePageData(currentPage, translationId, reciterId);
  const audio = useVerseAudioPlayer(verses, handlePageEnd, activeSurah?.englishName, settings.reciterName, settings.verseRepeat, settings.versePause);
  const { bookmarks, toggleBookmark, setBookmarkColor, isBookmarked, getBookmarkColor } = useBookmarks();
  const verseNotes = useVerseNotes();

  // Chapter-level audio with word timing
  // Derive from selected verse (handles pages with multiple surahs), fallback to activeSurah
  const chapterNumber = selectedVerseKey
    ? parseInt(selectedVerseKey.split(':')[0])
    : (activeSurah?.number ?? null);
  // Auto-advance page and sync selected verse when verse changes during playback
  const handleVerseChange = useCallback((verseKey: string) => {
    setSelectedVerseKey(verseKey);
    fetchVersePageNumber(verseKey).then(page => {
      followPlaybackToPage(page);
    });
  }, [followPlaybackToPage]);
  // Auto-advance to next surah when chapter audio finishes
  const [pendingAutoPlay, setPendingAutoPlay] = useState<string | null>(null);
  const handleChapterEnd = useCallback((finishedChapter: number) => {
    if (finishedChapter >= 114) return;
    const nextVerseKey = `${finishedChapter + 1}:1`;
    setPendingAutoPlay(nextVerseKey);
    fetchVersePageNumber(nextVerseKey).then(page => {
      followPlaybackToPage(page);
      setSelectedVerseKey(nextVerseKey);
    });
  }, [followPlaybackToPage]);
  const chapterAudio = useChapterAudioPlayer(chapterNumber, reciterId, handleVerseChange, handleChapterEnd, settings.verseRepeat, settings.versePause);

  // Auto-play next chapter once its audio data is loaded
  useEffect(() => {
    if (pendingAutoPlay && chapterAudio.chapterAudio) {
      const pendingChapter = parseInt(pendingAutoPlay.split(':')[0]);
      const loadedChapter = chapterAudio.chapterAudio.verseTimings[0]
        ? parseInt(chapterAudio.chapterAudio.verseTimings[0].verseKey.split(':')[0])
        : null;
      if (pendingChapter === loadedChapter) {
        chapterAudio.play(pendingAutoPlay);
        setPendingAutoPlay(null);
      }
    }
  }, [pendingAutoPlay, chapterAudio.chapterAudio, chapterAudio.play]);

  // Media Session: update lock screen / CarPlay with current verse
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const verseKey = chapterAudio.activeVerseKey;
    const isActive = chapterAudio.status === 'playing' || chapterAudio.status === 'paused';

    if (chapterAudio.status === 'playing') navigator.mediaSession.playbackState = 'playing';
    else if (chapterAudio.status === 'paused') navigator.mediaSession.playbackState = 'paused';
    else navigator.mediaSession.playbackState = 'none';

    if (!verseKey || !isActive) return;

    const [chStr, vStr] = verseKey.split(':');
    const chNum = parseInt(chStr);
    const surah = surahs.find(s => s.number === chNum);
    const title = surah
      ? `${surah.englishName} - Verse ${vStr}`
      : `Surah ${chStr}, Verse ${vStr}`;

    navigator.mediaSession.metadata = new MediaMetadata({
      title,
      artist: settings.reciterName || 'Mushaf Al-Qari',
      album: 'The Noble Quran',
      artwork: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
    });

    navigator.mediaSession.setActionHandler('play', () => chapterAudio.resume());
    navigator.mediaSession.setActionHandler('pause', () => chapterAudio.pause());
    navigator.mediaSession.setActionHandler('nexttrack', null);
    navigator.mediaSession.setActionHandler('previoustrack', null);
  }, [chapterAudio.activeVerseKey, chapterAudio.status, surahs, settings.reciterName, chapterAudio.resume, chapterAudio.pause]);

  // Effective active verse: only use per-verse player for whole-verse highlight
  // Chapter audio uses word-by-word highlighting instead of whole-verse
  const effectiveActiveVerseKey = audio.status === 'playing' ? audio.activeVerseKey : null;

  // Word-by-word recitation mode (Web Speech API for instant feedback)
  // In flowing mode, use words from all visible pages; in page mode, use current page
  const [flowingVisiblePages, setFlowingVisiblePages] = useState<number[]>([]);
  const [flowingWords, setFlowingWords] = useState<Array<{ verseKey: string; position: number; textUthmani: string }>>([]);
  const flowingWordsFetchRef = useRef('');

  useEffect(() => {
    if (settings.viewMode !== 'flowing' || flowingVisiblePages.length === 0) return;
    const key = flowingVisiblePages.join(',');
    if (key === flowingWordsFetchRef.current) return;
    flowingWordsFetchRef.current = key;

    const ctrl = new AbortController();
    (async () => {
      const allWords: Array<{ verseKey: string; position: number; textUthmani: string }> = [];
      const results = await Promise.all(
        flowingVisiblePages.map(p => fetchPageWords(p, ctrl.signal).catch(() => ({})))
      );
      for (const wordsMap of results) {
        for (const [verseKey, words] of Object.entries(wordsMap as Record<string, Array<{ position: number; textUthmani: string; charType: string }>>)) {
          for (const w of words) {
            if (w.charType === 'word') {
              allWords.push({ verseKey, position: w.position, textUthmani: w.textUthmani });
            }
          }
        }
      }
      if (!ctrl.signal.aborted) setFlowingWords(allWords);
    })();
    return () => ctrl.abort();
  }, [flowingVisiblePages, settings.viewMode]);

  const pageWords = verses.flatMap(v =>
    (v.words ?? [])
      .filter(w => w.charType === 'word')
      .map(w => ({ verseKey: v.verseKey, position: w.position, textUthmani: w.textUthmani }))
  );

  const recitationWords = settings.viewMode === 'flowing' && flowingWords.length > 0
    ? flowingWords
    : pageWords;
  const wordByWord = useWordByWordRecitation({
    words: recitationWords,
    onPageComplete: handlePageEnd,
    onNavigateToVerse: useCallback((verseKey: string) => {
      fetchVersePageNumber(verseKey).then(page => {
        setSelectedVerseKey(verseKey);
        followPlaybackToPage(page);
      });
    }, [followPlaybackToPage]),
    threshold: RECITATION_ACCURACY_PROFILES[settings.recitationAccuracy].threshold,
  });

  wordByWordRef.current = wordByWord;

  const audioActive = audio.status !== 'idle' || chapterAudio.status !== 'idle';
  const interactionLocked = audioActive || wordByWord.active || wordByWord.connecting;
  const interactionLockedRef = useRef(interactionLocked);
  useEffect(() => { interactionLockedRef.current = interactionLocked; }, [interactionLocked]);

  // Verses stay hidden after recite mode stops — only revealed when audio plays
  const [versesHidden, setVersesHidden] = useState(false);
  const versesHiddenRef = useRef(false);
  const chapterAudioPlayingRef = useRef(false);
  useEffect(() => { chapterAudioPlayingRef.current = chapterAudio.status === 'playing' || chapterAudio.status === 'loading'; }, [chapterAudio.status]);
  useEffect(() => {
    if (wordByWord.active) {
      setVersesHidden(settings.reciteHideVersesDefault);
      versesHiddenRef.current = settings.reciteHideVersesDefault;
    }
  }, [wordByWord.active, settings.reciteHideVersesDefault]);
  useEffect(() => {
    if (audio.status === 'playing' || chapterAudio.status === 'playing') { setVersesHidden(false); versesHiddenRef.current = false; }
  }, [audio.status, chapterAudio.status]);
  const reciteHideVerses = versesHidden;

  const getWordHighlight = useCallback((verseKey: string, position: number): string | undefined => {
    // Recite mode highlighting takes priority
    if (wordByWord.active || versesHidden) {
      const key = getWordStateKey(verseKey, position);
      return wordByWord.wordStates.get(key) ?? 'upcoming';
    }
    // Chapter audio word-by-word highlighting during playback
    if (chapterAudio.activeWord && chapterAudio.status === 'playing') {
      if (chapterAudio.activeWord.verseKey === verseKey && chapterAudio.activeWord.wordPosition === position) {
        return 'playing';
      }
    }
    return undefined;
  }, [wordByWord.active, wordByWord.wordStates, versesHidden, chapterAudio.activeWord, chapterAudio.status]);

  // Score → HSL color: 0.55 (red) → 1.0 (green)
  const getWordAccuracyColor = useCallback((verseKey: string, position: number): string | undefined => {
    if (!settings.showAccuracyColors) return undefined;
    if (!wordByWord.active && !versesHidden) return undefined;
    const key = getWordStateKey(verseKey, position);
    const score = wordByWord.wordScores.get(key);
    if (score == null) return undefined;
    // Map score 0.55–1.0 to hue 0 (red) → 120 (green)
    const minScore = 0.55;
    const t = Math.max(0, Math.min(1, (score - minScore) / (1.0 - minScore)));
    const hue = t * 120;
    return `hsl(${hue}, 80%, 45%)`;
  }, [settings.showAccuracyColors, wordByWord.active, wordByWord.wordScores, versesHidden]);

  const getWordTranslation = useCallback((verseKey: string, position: number): string | undefined => {
    if (!settings.showWordTooltip) return undefined;
    // Only show tooltip for the currently playing word
    if (chapterAudio.status !== 'playing' || !chapterAudio.activeWord) return undefined;
    if (chapterAudio.activeWord.verseKey !== verseKey || chapterAudio.activeWord.wordPosition !== position) return undefined;
    const verse = verses.find(v => v.verseKey === verseKey);
    const wordInfo = verse?.words?.find(w => w.position === position);
    return wordInfo?.translation || undefined;
  }, [settings.showWordTooltip, chapterAudio.status, chapterAudio.activeWord, verses]);

  const handleSelectPage= useCallback((page: number, verseKey?: string, openPanel?: boolean) => {
    if (interactionLockedRef.current) return;
    setSelectedVerseKey(verseKey ?? null);
    currentPageRef.current = page;
    setCurrentPage(page);
    setNavVersion(v => v + 1);
    if (openPanel) {
      setMenuTab('translation');
      setMenuOpen(true);
    } else if (!verseKey) {
      setMenuOpen(false);
    }
  }, []);

  const handleVerseLongPress = useCallback((verseKey: string) => {
    if (wordByWordRef.current?.active || versesHiddenRef.current || chapterAudioPlayingRef.current) return;
    setSelectedVerseKey(verseKey);
    setMenuTab('translation');
    setMenuOpen(true);
  }, []);

  const handleToggleVerses = useCallback(() => {
    setVersesHidden(prev => {
      versesHiddenRef.current = !prev;
      return !prev;
    });
  }, []);

  // FAB callbacks
  const handleFabPlay = useCallback(() => {
    // Resume if paused and user hasn't navigated to a different verse
    if (chapterAudio.status === 'paused') {
      const pausedAtVerse = chapterAudio.activeVerseKey;
      if (!selectedVerseKey || selectedVerseKey === pausedAtVerse) {
        chapterAudio.resume();
        return;
      }
    }
    // Play from selected verse or first verse on page
    if (selectedVerseKey) {
      chapterAudio.play(selectedVerseKey);
    } else {
      const firstVerse = verses[0];
      if (firstVerse) {
        chapterAudio.play(firstVerse.verseKey);
      } else {
        chapterAudio.play();
      }
    }
  }, [chapterAudio, selectedVerseKey, verses]);

  const handleFabStop = useCallback(() => {
    setPendingAutoPlay(null);
    audio.stop();
    chapterAudio.stop();
  }, [audio, chapterAudio]);

  const handleFabReciteStart = useCallback(() => {
    if (!settings.experimentalFeaturesEnabled) return;
    wordByWord.start();
  }, [settings.experimentalFeaturesEnabled, wordByWord]);

  const handleFabReciteStop = useCallback(() => {
    wordByWord.stop();
  }, [wordByWord]);

  const handleOpenStudy = useCallback(() => {
    if (interactionLockedRef.current) return;
    setMushafFullscreen(false);
    setMenuTab('translation');
    setMenuOpen(true);
  }, []);

  const handleOpenSettings = useCallback(() => {
    if (interactionLockedRef.current) return;
    setSettingsOpen(true);
  }, []);

  // Sync selectedVerseKey when per-verse audio advances (no auto-clear during playback)
  useEffect(() => {
    if (audio.activeVerseKey) {
      if (selectedVerseTimer.current) clearTimeout(selectedVerseTimer.current);
      setSelectedVerseKey(audio.activeVerseKey);
    }
  }, [audio.activeVerseKey]);

  // Persist last-read page/verse and sync URL path (/:surah/:verse or /:surah)
  useEffect(() => {
    try {
      localStorage.setItem('lastReadPage', String(currentPage));
      if (selectedVerseKey) {
        localStorage.setItem('lastReadVerse', selectedVerseKey);
      }
    } catch { /* ignore */ }
    if (!surahs.length) return;
    const surah = surahs.findLast(s => currentPage >= s.pages[0] && currentPage <= s.pages[1]);
    if (surah) {
      const pathBase = selectedVerseKey
        ? `/${selectedVerseKey.replace(':', '/')}`
        : `/${surah.number}`;
      if (window.location.pathname !== pathBase) {
        window.history.replaceState(null, '', pathBase);
      }
    }
  }, [currentPage, selectedVerseKey, surahs]);

  // Listen for popstate (browser back/forward) with path-based URLs
  useEffect(() => {
    const handler = () => {
      const path = window.location.pathname.replace(/\/$/, '');
      // Handle legacy hash URLs
      const hash = window.location.hash.slice(1);
      const pageMatch = hash.match(/page=(\d+)/);
      if (pageMatch) {
        const n = Number(pageMatch[1]);
        if (n >= 1 && n <= 604) setCurrentPage(n);
        return;
      }
      // Handle path-based URLs
      const match = path.match(/^\/(\d{1,3})(?:\/(\d{1,3}))?$/);
      if (match && surahs.length) {
        const surahNum = Number(match[1]);
        const verseNum = match[2] ? Number(match[2]) : undefined;
        const surah = surahs.find(s => s.number === surahNum);
        if (surah) {
          if (verseNum) {
            const verse = Math.min(verseNum, surah.numberOfAyahs);
            const verseKey = `${surahNum}:${verse}`;
            setSelectedVerseKey(verseKey);
            fetchVersePageNumber(verseKey).then(page => setCurrentPage(page));
          } else {
            setCurrentPage(surah.pages[0]);
          }
        }
      }
    };
    window.addEventListener('popstate', handler);
    return () => window.removeEventListener('popstate', handler);
  }, [surahs]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-stone-100 dark:bg-stone-900">
        <div className="w-10 h-10 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // Mushaf fullscreen: just the viewer, no chrome
  if (mushafFullscreen) {
    return (
      <div className="h-full overflow-auto bg-stone-900 flex flex-col pt-[env(safe-area-inset-top,0px)]">
        <main className="flex-1 min-h-0">
          <MushafViewer
            currentPage={currentPage}
            fullscreen={true}
            activeVerseKey={effectiveActiveVerseKey}
            selectedVerseKey={selectedVerseKey}
            verseGlowActive={verseGlowActive}
            activeSurahName={activeSurah?.englishName}
            reciteHideVerses={reciteHideVerses}
            getBookmarkColor={getBookmarkColor}
            getWordHighlight={getWordHighlight}
            getWordAccuracyColor={getWordAccuracyColor}
            getWordTranslation={getWordTranslation}
            audioPlaying={audioActive}
            reciting={wordByWord.active}
            reciteConnecting={wordByWord.connecting}
            reciteEnabled={settings.experimentalFeaturesEnabled}
            alwaysHighlightNavigationLabels={settings.alwaysHighlightNavigationLabels}
            onPageChange={handleSelectPage}
            onVerseSelect={selectVerse}
            onVerseLongPress={handleVerseLongPress}
            onToggleFullscreen={() => setMushafFullscreen(false)}
            onPlay={handleFabPlay}
            onPause={handleFabStop}
            onReciteStart={handleFabReciteStart}
            onReciteStop={handleFabReciteStop}
            onOpenStudy={handleOpenStudy}
          />
          <ReciteDebugOverlay logs={wordByWord.logs} active={wordByWord.active} show={settings.showDiagnostics} />
        </main>
        {interactionLocked && (
          <div
            className="fixed inset-0 z-[45]"
            data-interaction-lock
            onClick={wordByWord.active ? handleToggleVerses : undefined}
            role={wordByWord.active ? 'button' : undefined}
            aria-label={wordByWord.active ? 'Hide or reveal verses during recitation' : undefined}
          />
        )}
      </div>
    );
  }

  return (
    <div className="h-full bg-stone-200 dark:bg-stone-900 flex flex-col overflow-hidden pt-[env(safe-area-inset-top,0px)]">
      <div className="max-w-[1600px] w-full mx-auto flex flex-col bg-stone-100 dark:bg-stone-800 shadow-xl flex-1 min-h-0">
      <div className="flex-1 min-h-0 grid grid-cols-1">
        <main className="min-h-0 min-w-0 h-full overflow-visible">
          {settings.viewMode === 'flowing' ? (
            <MushafFlowingQcf4
              initialPage={currentPage}
              navVersion={navVersion}
              activeVerseKey={effectiveActiveVerseKey}
              activeSurahName={activeSurah?.englishName}
              selectedVerseKey={selectedVerseKey}
              verseGlowActive={verseGlowActive}
              reciteHideVerses={reciteHideVerses}
              getBookmarkColor={getBookmarkColor}
              getWordHighlight={getWordHighlight}
              getWordAccuracyColor={getWordAccuracyColor}
              getWordTranslation={getWordTranslation}
              onPageChange={(page: number) => {
                try { localStorage.setItem('lastReadPage', String(page)); } catch { /* ignore */ }
              }}
              onVerseSelect={(key: string | null) => {
                selectVerse(key);
                if (key) fetchVersePageNumber(key).then(page => setCurrentPage(page));
              }}
              onVerseLongPress={handleVerseLongPress}
              onToggleSidebar={(tab) => {
                if (interactionLockedRef.current) return;
                setMenuTab(tab ?? 'surah');
                setMenuOpen(true);
              }}
              onPlay={handleFabPlay}
              onPause={handleFabStop}
              onReciteStart={handleFabReciteStart}
              onReciteStop={handleFabReciteStop}
              onVisiblePagesChange={setFlowingVisiblePages}
              onOpenStudy={handleOpenStudy}
              audioPlaying={audioActive}
              reciting={wordByWord.active}
              reciteConnecting={wordByWord.connecting}
              reciteEnabled={settings.experimentalFeaturesEnabled}
              alwaysHighlightNavigationLabels={settings.alwaysHighlightNavigationLabels}
            />
          ) : (
            <MushafViewer
              currentPage={currentPage}
              fullscreen={false}
              activeVerseKey={effectiveActiveVerseKey}
              selectedVerseKey={selectedVerseKey}
              verseGlowActive={verseGlowActive}
              activeSurahName={activeSurah?.englishName}
              reciteHideVerses={reciteHideVerses}
              getBookmarkColor={getBookmarkColor}
              getWordHighlight={getWordHighlight}
              getWordAccuracyColor={getWordAccuracyColor}
              getWordTranslation={getWordTranslation}
              isPwa={isPwa}
              audioPlaying={audioActive}
              reciting={wordByWord.active}
              reciteConnecting={wordByWord.connecting}
              reciteEnabled={settings.experimentalFeaturesEnabled}
              alwaysHighlightNavigationLabels={settings.alwaysHighlightNavigationLabels}
              onPageChange={handleSelectPage}
              onVerseSelect={selectVerse}
              onVerseLongPress={handleVerseLongPress}
              onToggleFullscreen={() => setMushafFullscreen(true)}
              onToggleSidebar={(tab) => {
                if (interactionLockedRef.current) return;
                setMenuTab(tab ?? 'surah');
                setMenuOpen(true);
              }}
              onPlay={handleFabPlay}
              onPause={handleFabStop}
              onReciteStart={handleFabReciteStart}
              onReciteStop={handleFabReciteStop}
              onOpenStudy={handleOpenStudy}
            />
          )}
        </main>
      </div>

      <UnifiedMenu
        open={menuOpen}
        activeTab={menuTab}
        aiEnabled={settings.aiTier !== 'off'}
        onTabChange={setMenuTab}
        onClose={() => setMenuOpen(false)}
        onOpenSettings={() => {
          setMenuOpen(false);
          handleOpenSettings();
        }}
        navigationProps={{
          surahs,
          currentPage,
          activeSurah,
          onSelectPage: handleSelectPage,
          favorites,
          onToggleFavorite: toggleFavorite,
          verseBookmarks: bookmarks,
          onRemoveVerseBookmark: toggleBookmark,
          selectedVerse: verses.find((verse) => verse.verseKey === selectedVerseKey) ?? null,
          isVerseBookmarked: isBookmarked,
          onToggleVerseBookmark: toggleBookmark,
        }}
        studyProps={{
          verses,
          loading: dataLoading,
          activeVerseKey: effectiveActiveVerseKey,
          selectedVerseKey,
          translationId,
          currentPage,
          surahs,
          bookmarks,
          isBookmarked,
          onToggleBookmark: toggleBookmark,
          onSetBookmarkColor: setBookmarkColor,
          onTranslationChange: setTranslationId,
          onNavigateToPage: handleSelectPage,
          onVerseSelect: selectVerse,
          fullscreen: false,
          onToggleFullscreen: () => {},
          width: 620,
          onWidthChange: () => {},
          getNote: verseNotes.getNote,
          setNote: verseNotes.setNote,
          hasNote: verseNotes.hasNote,
          aiTier: settings.aiTier,
        }}
      />

      {interactionLocked && (
        <div
          className="fixed inset-0 z-[45]"
          data-interaction-lock
          onClick={wordByWord.active ? handleToggleVerses : undefined}
          role={wordByWord.active ? 'button' : undefined}
          aria-label={wordByWord.active ? 'Hide or reveal verses during recitation' : undefined}
        />
      )}

      {/* Settings modal */}
      {settingsOpen && (
        <SettingsPanel
          settings={settings}
          onUpdate={updateSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {showOnboarding && (
        <FirstRunOnboarding
          onChooseView={(viewMode) => updateSettings({ viewMode })}
          onComplete={() => {
            try {
              localStorage.setItem('quran-onboarding-complete', '1');
              localStorage.setItem(LAYOUT_WELCOME_MIGRATION_KEY, '1');
            } catch { /* ignore */ }
            setShowOnboarding(false);
          }}
        />
      )}

      {/* Left-edge swipe zone to open settings on mobile */}
      {!settingsOpen && (
        <div
          className="fixed top-0 left-0 bottom-0 w-[10vw] z-50 md:hidden"
          onTouchStart={(e) => {
            const t = e.touches[0];
            (e.currentTarget as HTMLElement).dataset.startX = String(t.clientX);
            (e.currentTarget as HTMLElement).dataset.startY = String(t.clientY);
          }}
          onTouchEnd={(e) => {
            const el = e.currentTarget as HTMLElement;
            const startX = Number(el.dataset.startX ?? 0);
            const startY = Number(el.dataset.startY ?? 0);
            const endX = e.changedTouches[0].clientX;
            const endY = e.changedTouches[0].clientY;
            const dx = endX - startX;
            const dy = Math.abs(endY - startY);
            if (dx > 40 && dy < dx && !interactionLockedRef.current) {
              handleOpenSettings();
            }
          }}
        />
      )}

      </div>
      <ReciteDebugOverlay logs={wordByWord.logs} active={wordByWord.active} show={settings.showDiagnostics} />
    </div>
  );
}

export default App;
