import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { FAMOUS_TRANSLATORS, FAMOUS_TAFSIRS, fetchVerseTafsir, TRANSLATION_LANGUAGES, translateText } from '../api/quran';
import type { PageVerse, TranslatorInfo, TafsirInfo } from '../api/quran';
import type { BookmarkedVerse } from '../hooks/useBookmarks';

type Tab = 'translation' | 'tafsir' | 'bookmarks';

interface RightPanelProps {
  verses: PageVerse[];
  loading: boolean;
  activeVerseKey: string | null;
  selectedVerseKey: string | null;
  translationId: number;
  currentPage: number;
  bookmarks: BookmarkedVerse[];
  isBookmarked: (verseKey: string) => boolean;
  onToggleBookmark: (verse: BookmarkedVerse) => void;
  onTranslationChange: (id: number) => void;
  onPlayFrom: (verseKey: string) => void;
  onStop: () => void;
  onNavigateToPage: (page: number) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  open: boolean;
  onClose: () => void;
}

/** Strip HTML tags and footnote markers from translation text */
function stripHtml(html: string): string {
  return html
    .replace(/<sup[^>]*>.*?<\/sup>/gi, '')
    .replace(/<[^>]+>/g, '')
    .trim();
}

export function RightPanel({
  verses,
  loading,
  activeVerseKey,
  selectedVerseKey,
  translationId,
  currentPage,
  bookmarks,
  isBookmarked,
  onToggleBookmark,
  onTranslationChange,
  onPlayFrom,
  onStop,
  onNavigateToPage,
  collapsed,
  onToggleCollapse,
  open,
  onClose,
}: RightPanelProps) {
  const [tab, setTab] = useState<Tab>('translation');

  // Desktop collapsed strip (only when not open on mobile)
  if (collapsed && !open) {
    return (
      <div
        className="h-full bg-purple-800 flex-col items-center py-3 cursor-pointer hover:bg-purple-700 transition-colors hidden lg:flex"
        onClick={onToggleCollapse}
        title="Expand Translation/Tafsir panel"
      >
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5 text-white">
          <path fillRule="evenodd" d="M11.78 5.22a.75.75 0 010 1.06L8.06 10l3.72 3.72a.75.75 0 11-1.06 1.06l-4.25-4.25a.75.75 0 010-1.06l4.25-4.25a.75.75 0 011.06 0z" clipRule="evenodd" />
        </svg>
        <span className="text-purple-200 text-xs mt-2" style={{ writingMode: 'vertical-rl' }}>Translation / Tafsir</span>
      </div>
    );
  }

  return (
    <>
      {/* Backdrop (mobile) */}
      {open && (
        <div className="fixed inset-0 top-[var(--banner-h,56px)] bg-black/30 z-30 lg:hidden" onClick={onClose} />
      )}

      <aside
        className={[
          'z-40 bg-white border-l border-gray-200 flex-col min-h-0 min-w-0 overflow-hidden',
          'max-lg:fixed max-lg:right-0 max-lg:top-[var(--banner-h,56px)] max-lg:bottom-0 max-lg:w-80 max-lg:transition-transform max-lg:duration-200',
          open ? 'max-lg:translate-x-0 max-lg:flex' : 'max-lg:translate-x-full max-lg:hidden',
          'lg:flex lg:h-full',
        ].join(' ')}
        dir="ltr"
      >
        {/* Header */}
        <div className="bg-purple-800 text-white px-4 py-3 flex items-center justify-between shrink-0 cursor-pointer hover:bg-purple-700 transition-colors" onClick={onToggleCollapse}>
          <h2 className="text-lg font-bold tracking-tight">
            {tab === 'translation' ? 'Translation' : tab === 'tafsir' ? 'Tafsir' : 'Bookmarks'}
          </h2>
          <div className="flex items-center gap-1">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5 max-lg:hidden text-purple-200">
              <path fillRule="evenodd" d="M8.22 5.22a.75.75 0 011.06 0l4.25 4.25a.75.75 0 010 1.06l-4.25 4.25a.75.75 0 01-1.06-1.06L11.94 10 8.22 6.28a.75.75 0 010-1.06z" clipRule="evenodd" />
            </svg>
            <button onClick={(e) => { e.stopPropagation(); onClose(); }} className="lg:hidden text-purple-200 hover:text-white">✕</button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-gray-200 shrink-0">
          <button
            onClick={() => setTab('translation')}
            className={[
              'flex-1 py-2.5 text-sm font-medium transition-colors',
              tab === 'translation'
                ? 'text-purple-700 border-b-2 border-purple-600'
                : 'text-gray-500 hover:text-gray-700',
            ].join(' ')}
          >
            Translation
          </button>
          <button
            onClick={() => setTab('tafsir')}
            className={[
              'flex-1 py-2.5 text-sm font-medium transition-colors',
              tab === 'tafsir'
                ? 'text-purple-700 border-b-2 border-purple-600'
                : 'text-gray-500 hover:text-gray-700',
            ].join(' ')}
          >
            Tafsir
          </button>
          <button
            onClick={() => setTab('bookmarks')}
            className={[
              'flex-1 py-2.5 text-sm font-medium transition-colors relative',
              tab === 'bookmarks'
                ? 'text-emerald-700 border-b-2 border-emerald-600'
                : 'text-gray-500 hover:text-gray-700',
            ].join(' ')}
          >
            Bookmarks
            {bookmarks.length > 0 && (
              <span className="ml-1 inline-flex items-center justify-center w-4 h-4 text-[10px] font-bold rounded-full bg-emerald-100 text-emerald-700">
                {bookmarks.length}
              </span>
            )}
          </button>
        </div>

        {/* Resource selector */}
        {tab !== 'bookmarks' && (
          <div className="px-3 py-2 border-b border-gray-100 shrink-0">
            {tab === 'translation' ? (
              <TranslatorSelector value={translationId} onChange={onTranslationChange} />
            ) : (
              <TafsirSelector />
            )}
          </div>
        )}

        {/* Scrollable verse list */}
        <div
          className="flex-1 overflow-y-auto overscroll-contain"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {tab === 'bookmarks' ? (
            <BookmarksList
              bookmarks={bookmarks}
              onNavigateToPage={onNavigateToPage}
              onToggleBookmark={onToggleBookmark}
            />
          ) : loading ? (
            <div className="flex items-center justify-center py-12">
              <div className="w-6 h-6 border-2 border-purple-600 border-t-transparent rounded-full animate-spin" />
            </div>
          ) : tab === 'translation' ? (
            <TranslationList
              verses={verses}
              activeVerseKey={activeVerseKey}
              selectedVerseKey={selectedVerseKey}
              currentPage={currentPage}
              isBookmarked={isBookmarked}
              onToggleBookmark={onToggleBookmark}
              onPlayFrom={onPlayFrom}
              onStop={onStop}
            />
          ) : (
            <TafsirList
              verses={verses}
              activeVerseKey={activeVerseKey}
              selectedVerseKey={selectedVerseKey}
              currentPage={currentPage}
              isBookmarked={isBookmarked}
              onToggleBookmark={onToggleBookmark}
              onPlayFrom={onPlayFrom}
              onStop={onStop}
            />
          )}
        </div>
      </aside>
    </>
  );
}

// ── Sub-components ───────────────────────────────────────────────────────────

function TranslatorSelector({ value, onChange }: { value: number; onChange: (id: number) => void }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full text-xs border border-gray-200 rounded px-2 py-1.5 bg-gray-50 focus:outline-none focus:ring-1 focus:ring-purple-400"
    >
      {FAMOUS_TRANSLATORS.map((t: TranslatorInfo) => (
        <option key={t.id} value={t.id}>{t.name} — {t.authorName}</option>
      ))}
    </select>
  );
}

function TafsirSelector() {
  // Tafsir selector is managed within TafsirList since it's per-verse lazy-loaded
  return (
    <div className="text-xs text-gray-500">
      Select a verse to view its tafsir. Tafsir is loaded on demand.
    </div>
  );
}

// ── Bookmark icon (shared) ────────────────────────────────────────────────────

function BookmarkIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 20 20"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={filled ? 0 : 1.5}
      className="w-4 h-4"
    >
      <path d="M5 2a2 2 0 00-2 2v14l7-3 7 3V4a2 2 0 00-2-2H5z" />
    </svg>
  );
}

// ── BookmarksList ─────────────────────────────────────────────────────────────

function BookmarksList({
  bookmarks,
  onNavigateToPage,
  onToggleBookmark,
}: {
  bookmarks: BookmarkedVerse[];
  onNavigateToPage: (page: number) => void;
  onToggleBookmark: (verse: BookmarkedVerse) => void;
}) {
  if (bookmarks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-6 text-center gap-3">
        <BookmarkIcon filled={false} />
        <p className="text-sm text-gray-500">No bookmarks yet.</p>
        <p className="text-xs text-gray-400">Tap the bookmark icon next to any verse to save it here.</p>
      </div>
    );
  }

  return (
    <div className="divide-y divide-gray-100">
      {bookmarks.map((b) => (
        <div key={b.verseKey} className="px-3 py-3">
          <div className="flex items-center justify-between mb-1.5">
            <button
              onClick={() => onNavigateToPage(b.pageNumber)}
              className="text-xs font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full hover:bg-emerald-200 transition-colors"
              title={`Go to page ${b.pageNumber}`}
            >
              {b.verseKey} · p.{b.pageNumber}
            </button>
            <button
              onClick={() => onToggleBookmark(b)}
              title="Remove bookmark"
              className="p-1 rounded text-emerald-600 hover:text-red-400 transition-colors"
            >
              <BookmarkIcon filled={true} />
            </button>
          </div>
          <p className="font-arabic text-base leading-loose text-gray-800 mb-1.5 break-words" dir="rtl">
            {b.textUthmani}
          </p>
          {b.translation && (
            <p className="text-sm text-gray-600 leading-relaxed break-words">
              {stripHtml(b.translation)}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

function TranslationList({
  verses,
  activeVerseKey,
  selectedVerseKey,
  currentPage,
  isBookmarked,
  onToggleBookmark,
  onPlayFrom,
  onStop,
}: {
  verses: PageVerse[];
  activeVerseKey: string | null;
  selectedVerseKey: string | null;
  currentPage: number;
  isBookmarked: (verseKey: string) => boolean;
  onToggleBookmark: (verse: BookmarkedVerse) => void;
  onPlayFrom: (k: string) => void;
  onStop: () => void;
}) {
  const verseRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Auto-scroll to selected verse when it changes
  useEffect(() => {
    if (selectedVerseKey && verseRefs.current[selectedVerseKey]) {
      verseRefs.current[selectedVerseKey].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [selectedVerseKey]);

  return (
    <div className="divide-y divide-gray-100 min-w-0">
      {verses.map((v) => {
        const isActive = v.verseKey === activeVerseKey;
        const isSelected = v.verseKey === selectedVerseKey;
        const bookmarked = isBookmarked(v.verseKey);
        return (
          <div
            key={v.verseKey}
            ref={(el) => { verseRefs.current[v.verseKey] = el; }}
            className={[
              'px-3 py-3 transition-colors min-w-0',
              isActive ? 'bg-purple-50 ring-1 ring-inset ring-purple-200' : '',
              isSelected && !isActive ? 'bg-amber-50 ring-1 ring-inset ring-amber-300' : '',
            ].join(' ')}
          >
            {/* Verse header with play and bookmark buttons */}
            <div className="flex items-center justify-between mb-1.5">
              <span className={[
                'text-xs font-semibold px-2 py-0.5 rounded-full',
                isSelected ? 'text-amber-800 bg-amber-100' : 'text-purple-700 bg-purple-100',
              ].join(' ')}>
                {v.verseKey}
              </span>
              <div className="flex gap-1">
                {isActive ? (
                  <button
                    onClick={onStop}
                    title="Stop"
                    className="p-1 rounded hover:bg-red-100 text-red-500 hover:text-red-600 transition-colors"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                      <path fillRule="evenodd" d="M4.5 7.5a3 3 0 013-3h5a3 3 0 013 3v5a3 3 0 01-3 3h-5a3 3 0 01-3-3v-5z" clipRule="evenodd" />
                    </svg>
                  </button>
                ) : (
                  <button
                    onClick={() => onPlayFrom(v.verseKey)}
                    title="Play from this verse"
                    className="p-1 rounded hover:bg-purple-100 text-gray-400 hover:text-purple-600 transition-colors"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                      <path d="M6.3 2.84A1.5 1.5 0 004 4.11v11.78a1.5 1.5 0 002.3 1.27l9.344-5.891a1.5 1.5 0 000-2.538L6.3 2.84z" />
                    </svg>
                  </button>
                )}
                <button
                  onClick={() => onToggleBookmark({
                    verseKey: v.verseKey,
                    textUthmani: v.textUthmani,
                    translation: v.translation ?? '',
                    pageNumber: currentPage,
                  })}
                  title={bookmarked ? 'Remove bookmark' : 'Bookmark this verse'}
                  className={[
                    'p-1 rounded transition-colors',
                    bookmarked
                      ? 'text-emerald-600 hover:text-red-400'
                      : 'text-gray-400 hover:text-emerald-600',
                  ].join(' ')}
                >
                  <BookmarkIcon filled={bookmarked} />
                </button>
              </div>
            </div>

            {/* Arabic text */}
            <p className="font-arabic text-base leading-loose text-gray-800 mb-2 break-words overflow-hidden" dir="rtl">
              {v.textUthmani}
            </p>

            {/* Translation */}
            {v.translation && (
              <p className="text-sm text-gray-600 leading-relaxed break-words">
                {stripHtml(v.translation)}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

function TafsirList({
  verses,
  activeVerseKey,
  selectedVerseKey,
  currentPage,
  isBookmarked,
  onToggleBookmark,
  onPlayFrom,
  onStop,
}: {
  verses: PageVerse[];
  activeVerseKey: string | null;
  selectedVerseKey: string | null;
  currentPage: number;
  isBookmarked: (verseKey: string) => boolean;
  onToggleBookmark: (verse: BookmarkedVerse) => void;
  onPlayFrom: (k: string) => void;
  onStop: () => void;
}) {
  const [expandedVerse, setExpandedVerse] = useState<string | null>(null);
  const [tafsirText, setTafsirText] = useState<Record<string, string>>({});
  const [tafsirLoading, setTafsirLoading] = useState<string | null>(null);
  const [selectedTafsir, setSelectedTafsir] = useState(FAMOUS_TAFSIRS[0].id);
  const verseRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Auto-scroll to selected verse when it changes
  useEffect(() => {
    if (selectedVerseKey && verseRefs.current[selectedVerseKey]) {
      verseRefs.current[selectedVerseKey].scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [selectedVerseKey]);

  const isArabicTafsir = useMemo(
    () => FAMOUS_TAFSIRS.find((t) => t.id === selectedTafsir)?.languageName === 'arabic',
    [selectedTafsir],
  );

  const englishTafsirs = FAMOUS_TAFSIRS.filter((t) => t.languageName === 'english');
  const arabicTafsirs = FAMOUS_TAFSIRS.filter((t) => t.languageName === 'arabic');

  const loadTafsir = useCallback(async (verseKey: string) => {
    if (expandedVerse === verseKey) {
      setExpandedVerse(null);
      return;
    }
    setExpandedVerse(verseKey);
    const cacheKey = `${selectedTafsir}:${verseKey}`;
    if (tafsirText[cacheKey]) return;

    setTafsirLoading(verseKey);
    try {
      const text = await fetchVerseTafsir(verseKey, selectedTafsir);
      setTafsirText((prev) => ({ ...prev, [cacheKey]: text }));
    } catch {
      setTafsirText((prev) => ({ ...prev, [cacheKey]: 'Failed to load tafsir.' }));
    } finally {
      setTafsirLoading(null);
    }
  }, [expandedVerse, selectedTafsir, tafsirText]);

  return (
    <div>
      {/* Tafsir source selector */}
      <div className="px-3 py-2 border-b border-gray-100">
        <select
          value={selectedTafsir}
          onChange={(e) => {
            setSelectedTafsir(Number(e.target.value));
            setExpandedVerse(null);
          }}
          className="w-full text-xs border border-gray-200 rounded px-2 py-1.5 bg-gray-50 focus:outline-none focus:ring-1 focus:ring-purple-400"
        >
          <optgroup label="English">
            {englishTafsirs.map((t: TafsirInfo) => (
              <option key={t.id} value={t.id}>{t.name} — {t.authorName}</option>
            ))}
          </optgroup>
          <optgroup label="Classical Arabic / عربي كلاسيكي">
            {arabicTafsirs.map((t: TafsirInfo) => (
              <option key={t.id} value={t.id}>{t.name} — {t.authorName}</option>
            ))}
          </optgroup>
        </select>
      </div>

      <div className="divide-y divide-gray-100">
        {verses.map((v) => {
          const isActive = v.verseKey === activeVerseKey;
          const isSelected = v.verseKey === selectedVerseKey;
          const isExpanded = expandedVerse === v.verseKey;
          const cacheKey = `${selectedTafsir}:${v.verseKey}`;
          const text = tafsirText[cacheKey];
          const bookmarked = isBookmarked(v.verseKey);

          return (
            <div
              key={v.verseKey}
              ref={(el) => { verseRefs.current[v.verseKey] = el; }}
              className={[
                'transition-colors',
                isActive ? 'bg-purple-50' : '',
                isSelected && !isActive ? 'bg-amber-50' : '',
              ].join(' ')}
            >
              {/* Verse row - click to expand tafsir */}
              <button
                onClick={() => loadTafsir(v.verseKey)}
                className="w-full px-3 py-3 text-left hover:bg-gray-50 transition-colors"
              >
                <div className="flex items-center justify-between mb-1">
                  <span className={[
                    'text-xs font-semibold px-2 py-0.5 rounded-full',
                    isSelected ? 'text-amber-800 bg-amber-100' : 'text-purple-700 bg-purple-100',
                  ].join(' ')}>
                    {v.verseKey}
                  </span>
                  <div className="flex items-center gap-1">
                    {isActive ? (
                      <button
                        onClick={(e) => { e.stopPropagation(); onStop(); }}
                        title="Stop"
                        className="p-1 rounded hover:bg-red-100 text-red-500 hover:text-red-600"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5">
                          <path fillRule="evenodd" d="M4.5 7.5a3 3 0 013-3h5a3 3 0 013 3v5a3 3 0 01-3 3h-5a3 3 0 01-3-3v-5z" clipRule="evenodd" />
                        </svg>
                      </button>
                    ) : (
                      <button
                        onClick={(e) => { e.stopPropagation(); onPlayFrom(v.verseKey); }}
                        title="Play from this verse"
                        className="p-1 rounded hover:bg-purple-100 text-gray-400 hover:text-purple-600"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-3.5 h-3.5">
                          <path d="M6.3 2.84A1.5 1.5 0 004 4.11v11.78a1.5 1.5 0 002.3 1.27l9.344-5.891a1.5 1.5 0 000-2.538L6.3 2.84z" />
                        </svg>
                      </button>
                    )}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleBookmark({
                          verseKey: v.verseKey,
                          textUthmani: v.textUthmani,
                          translation: v.translation ?? '',
                          pageNumber: currentPage,
                        });
                      }}
                      title={bookmarked ? 'Remove bookmark' : 'Bookmark this verse'}
                      className={[
                        'p-1 rounded transition-colors',
                        bookmarked
                          ? 'text-emerald-600 hover:text-red-400'
                          : 'text-gray-400 hover:text-emerald-600',
                      ].join(' ')}
                    >
                      <BookmarkIcon filled={bookmarked} />
                    </button>
                    <span className="text-gray-400 text-xs ml-1">{isExpanded ? '▲' : '▼'}</span>
                  </div>
                </div>
                <p className="font-arabic text-sm leading-loose text-gray-800" dir="rtl">
                  {v.textUthmani}
                </p>
              </button>

              {/* Expanded tafsir content */}
              {isExpanded && (
                <div className="px-3 pb-3">
                  {tafsirLoading === v.verseKey ? (
                    <div className="flex justify-center py-4">
                      <div className="w-5 h-5 border-2 border-purple-500 border-t-transparent rounded-full animate-spin" />
                    </div>
                  ) : text ? (
                    <>
                      <div
                        className={[
                          'text-gray-600 leading-relaxed prose prose-sm max-w-none [&_h1]:font-bold [&_h1]:mt-2 [&_h2]:font-semibold [&_p]:my-1',
                          isArabicTafsir
                            ? 'font-arabic text-base [&_h1]:text-lg [&_h2]:text-base'
                            : 'text-sm [&_h1]:text-base [&_h2]:text-sm',
                        ].join(' ')}
                        dir={isArabicTafsir ? 'rtl' : 'ltr'}
                        dangerouslySetInnerHTML={{ __html: text }}
                      />
                      {isArabicTafsir && (
                        <TafsirTranslation
                          tafsirId={selectedTafsir}
                          verseKey={v.verseKey}
                          arabicHtml={text}
                        />
                      )}
                    </>
                  ) : (
                    <p className="text-sm text-gray-400 italic">No tafsir available for this verse.</p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── TafsirTranslation ─────────────────────────────────────────────────────────

function TafsirTranslation({
  tafsirId,
  verseKey,
  arabicHtml,
}: {
  tafsirId: number;
  verseKey: string;
  arabicHtml: string;
}) {
  const [selectedLang, setSelectedLang] = useState('');
  const [translatedBlocks, setTranslatedBlocks] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const cacheKey = `${tafsirId}:${verseKey}:${selectedLang}`;
  const cached = translatedBlocks[cacheKey];

  const handleTranslate = useCallback(async (lang: string) => {
    setSelectedLang(lang);
    if (!lang) return;

    const key = `${tafsirId}:${verseKey}:${lang}`;
    if (translatedBlocks[key]) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const blocks = await translateText(arabicHtml, lang, controller.signal);
      setTranslatedBlocks((prev) => ({ ...prev, [key]: blocks }));
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        setError('Translation failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }, [tafsirId, verseKey, arabicHtml, translatedBlocks]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const langName = TRANSLATION_LANGUAGES.find((l) => l.code === selectedLang)?.name;

  return (
    <div className="mt-3 border-t border-gray-200 pt-3">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs text-gray-500">🌐 Translate to:</span>
        <select
          value={selectedLang}
          onChange={(e) => handleTranslate(e.target.value)}
          className="text-xs border border-gray-200 rounded px-2 py-1 bg-gray-50 focus:outline-none focus:ring-1 focus:ring-purple-400"
        >
          <option value="">Select language…</option>
          {TRANSLATION_LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>{l.name}</option>
          ))}
        </select>
      </div>

      {loading && (
        <div className="flex items-center gap-2 mt-2">
          <div className="w-4 h-4 border-2 border-purple-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-xs text-gray-500">Translating to {langName}…</span>
        </div>
      )}

      {error && (
        <p className="text-xs text-red-500 mt-2">{error}</p>
      )}

      {cached && !loading && (
        <div className="mt-2 bg-blue-50 rounded-lg p-3 border border-blue-100">
          <p className="text-[10px] font-semibold text-blue-600 uppercase tracking-wide mb-1.5">
            {langName} Translation
          </p>
          <div className="text-sm text-gray-700 leading-relaxed space-y-2" dir="ltr">
            {cached.map((block, i) => (
              <p key={i} style={{ whiteSpace: 'pre-wrap' }}>{block}</p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}