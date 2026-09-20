import { useEffect } from 'react';
import { Sidebar } from './Sidebar';
import type { SidebarProps } from './Sidebar';
import { RightPanel } from './RightPanel';
import type { RightPanelProps } from './RightPanel';

export type UnifiedMenuTab = 'surah' | 'juz' | 'translation' | 'bookmarks' | 'ai';

interface UnifiedMenuProps {
  open: boolean;
  activeTab: UnifiedMenuTab;
  aiEnabled: boolean;
  onTabChange: (tab: UnifiedMenuTab) => void;
  onClose: () => void;
  onOpenSettings: () => void;
  navigationProps: Omit<SidebarProps, 'open' | 'activeTab' | 'onClose' | 'inline' | 'embedded' | 'onToggleSettings'>;
  studyProps: Omit<RightPanelProps, 'open' | 'onClose' | 'inline' | 'embedded' | 'embeddedTab' | 'requestedTab' | 'onTabShown'>;
}

const TABS: { id: UnifiedMenuTab; label: string }[] = [
  { id: 'surah', label: 'Surah' },
  { id: 'juz', label: 'Juz' },
  { id: 'bookmarks', label: 'Saved' },
  { id: 'translation', label: 'Study' },
  { id: 'ai', label: 'AI' },
];

export function UnifiedMenu({
  open,
  activeTab,
  aiEnabled,
  onTabChange,
  onClose,
  onOpenSettings,
  navigationProps,
  studyProps,
}: UnifiedMenuProps) {
  useEffect(() => {
    if (!aiEnabled && activeTab === 'ai') onTabChange('translation');
  }, [activeTab, aiEnabled, onTabChange]);

  if (!open) return null;

  const navigationTab = activeTab === 'bookmarks' ? 'bookmarked' : activeTab;
  const showNavigation = activeTab === 'surah' || activeTab === 'juz' || activeTab === 'bookmarks';

  return (
    <div className="fixed inset-0 z-40" data-unified-menu>
      <button
        type="button"
        className="absolute inset-0 hidden bg-black/35 backdrop-blur-[1px] md:block"
        onClick={onClose}
        aria-label="Close reader menu"
      />
      <aside className="absolute inset-0 flex min-h-0 flex-col overflow-hidden bg-stone-100 shadow-2xl dark:bg-stone-900 md:left-auto md:w-[min(620px,92vw)] md:border-l md:border-gray-200 md:dark:border-stone-700">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-gray-200 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top,0px))] dark:border-stone-700">
          <h2 className="text-lg font-bold text-emerald-700 dark:text-emerald-300">Mushaf Al-Qari</h2>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onOpenSettings}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-gray-500 hover:bg-gray-200/70 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-stone-700 dark:hover:text-gray-100"
              aria-label="Open settings"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 15.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.4 15a1.7 1.7 0 00.34 1.88l.06.06-2.83 2.83-.06-.06A1.7 1.7 0 0015 19.4a1.7 1.7 0 00-1 .6 1.7 1.7 0 00-.4 1.1V21h-4v-.1A1.7 1.7 0 008.6 19.4a1.7 1.7 0 00-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 004.6 15a1.7 1.7 0 00-.6-1 1.7 1.7 0 00-1.1-.4H3v-4h.1A1.7 1.7 0 004.6 8.6a1.7 1.7 0 00-.34-1.88l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 009 4.6a1.7 1.7 0 001-.6 1.7 1.7 0 00.4-1.1V3h4v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.88-.34l.06-.06 2.83 2.83-.06.06A1.7 1.7 0 0019.4 9c.15.4.36.74.6 1 .3.3.7.5 1.1.5h.1v4h-.1a1.7 1.7 0 00-1.7.5z" />
              </svg>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-gray-500 hover:bg-gray-200/70 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-stone-700 dark:hover:text-gray-100"
              aria-label="Close reader menu"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
              </svg>
            </button>
          </div>
        </div>

        <div className="shrink-0 border-b border-gray-200 px-3 py-2 dark:border-stone-700">
          <div
            data-menu-tabs
            className={`grid w-full gap-1 rounded-xl bg-stone-200/70 p-1 dark:bg-stone-800 ${
              aiEnabled ? 'grid-cols-5' : 'grid-cols-4'
            }`}
          >
            {TABS.filter((tab) => tab.id !== 'ai' || aiEnabled).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                className={[
                  'min-h-[44px] min-w-0 rounded-lg px-1 text-sm font-semibold leading-tight transition-colors',
                  activeTab === tab.id
                    ? 'bg-white text-emerald-700 shadow-sm dark:bg-stone-700 dark:text-emerald-300'
                    : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-100',
                ].join(' ')}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex min-h-0 flex-1">
          {showNavigation ? (
            <Sidebar
              {...navigationProps}
              open
              activeTab={navigationTab as 'surah' | 'juz' | 'bookmarked'}
              onClose={onClose}
              embedded
            />
          ) : (
            <RightPanel
              {...studyProps}
              open
              onClose={onClose}
              embedded
              embeddedTab={activeTab === 'ai' ? 'ai' : 'verses'}
            />
          )}
        </div>
      </aside>
    </div>
  );
}
