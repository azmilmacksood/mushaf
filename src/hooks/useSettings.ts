import { useState, useCallback } from 'react';

export type AiMode = 'off' | 'quick' | 'classic';
export type SwipeDirection = 'horizontal' | 'vertical';
export type RecitationAccuracy = 'beginner' | 'intermediate' | 'advanced';
export type ViewMode = 'mushaf' | 'flowing';
export type VersePause = 'none' | 'short' | 'default' | 'long';
export type ThemeMode = 'system' | 'light' | 'dark';

export interface AppSettings {
  reciterId: number;
  reciterName: string;
  translationId: number;
  aiTier: AiMode;
  experimentalFeaturesEnabled: boolean;
  swipeDirection: SwipeDirection;
  viewMode: ViewMode;
  reciteHideVerses: boolean;
  reciteHideVersesDefault: boolean;
  recitationAccuracy: RecitationAccuracy;
  showDiagnostics: boolean;
  showWordTooltip: boolean;
  showAccuracyColors: boolean;
  alwaysHighlightNavigationLabels: boolean;
  verseRepeat: number;
  versePause: VersePause;
  theme: ThemeMode;
}

const STORAGE_KEY = 'quranAppSettings';
const NAVIGATION_HIGHLIGHT_DEFAULT_MIGRATION_KEY = 'quranAppAlwaysHighlightDefaultV1';

const DEFAULT_SETTINGS: AppSettings = {
  reciterId: 6,        // Sheikh Mahmoud Khalil al-Husary
  reciterName: 'Sheikh Mahmoud Khalil al-Husary',
  translationId: 20,   // Saheeh English
  aiTier: 'classic',
  experimentalFeaturesEnabled: false,
  swipeDirection: 'horizontal',
  viewMode: 'mushaf',
  reciteHideVerses: false,
  reciteHideVersesDefault: false,
  recitationAccuracy: 'intermediate',
  showDiagnostics: false,
  showWordTooltip: true,
  showAccuracyColors: false,
  alwaysHighlightNavigationLabels: true,
  verseRepeat: 1,
  versePause: 'none',
  theme: 'system',
};

export const POPULAR_RECITERS = [
  { id: 6, name: 'Sheikh Mahmoud Khalil al-Husary' },
  { id: 7, name: 'Sheikh Mishari Rashid al-Afasy - 1' },
  { id: 173, name: 'Sheikh Mishari Rashid al-Afasy - 2' },
  { id: 1, name: 'Sheikh AbdulBaset AbdulSamad (Murattal)' },
  { id: 2, name: 'Sheikh AbdulBaset AbdulSamad (Mujawwad)' },
  { id: 3, name: 'Sheikh Abdur-Rahman as-Sudais' },
  { id: 4, name: 'Sheikh Abu Bakr al-Shatri' },
  { id: 5, name: 'Sheikh Hani ar-Rifai' },
  { id: 9, name: 'Sheikh Mohamed Siddiq al-Minshawi' },
  { id: 168, name: 'Sheikh Mohamed Siddiq al-Minshawi (Kids Repeat)' },
  { id: 10, name: 'Sheikh Sa\'ud ash-Shuraym' },
  { id: 97, name: 'Sheikh Yasser ad-Dossari' },
  { id: 161, name: 'Sheikh Khalifah al-Tunaiji' },
  { id: 12, name: 'Sheikh Mahmoud Khalil al-Husary (Muallim)' },
];

export const RECITATION_ACCURACY_PROFILES: Record<RecitationAccuracy, { label: string; description: string; threshold: number }> = {
  beginner: {
    label: 'Beginner',
    description: 'Lenient matching, accepts approximate pronunciation',
    threshold: 0.55,
  },
  intermediate: {
    label: 'Intermediate',
    description: 'Balanced accuracy for regular practice',
    threshold: 0.70,
  },
  advanced: {
    label: 'Advanced',
    description: 'Strict matching, expects precise pronunciation',
    threshold: 0.82,
  },
};

export const VERSE_PAUSE_OPTIONS: Record<VersePause, { label: string; description: string }> = {
  none: { label: 'Continuous', description: 'No pause between verses' },
  short: { label: 'Brief', description: '2 second pause between verses' },
  default: { label: 'Natural', description: '4 second pause between verses' },
  long: { label: 'Extended', description: '8 second pause between verses' },
};

export const AI_TIER_INFO: Record<AiMode, { label: string; description: string; limit: string }> = {
  off: {
    label: 'Off',
    description: 'Hide AI tools and disable AI requests',
    limit: 'Disabled',
  },
  quick: {
    label: 'Quick',
    description: 'Fast, concise answers',
    limit: 'Unlimited',
  },
  classic: {
    label: 'Classic',
    description: 'Strictly classical tafsir sources',
    limit: '10/day',
  },
};

function loadSettings(): AppSettings {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      const shouldApplyNavigationHighlightDefault =
        localStorage.getItem(NAVIGATION_HIGHLIGHT_DEFAULT_MIGRATION_KEY) !== '1';
      const theme: ThemeMode = parsed.theme === 'light' || parsed.theme === 'dark' || parsed.theme === 'system'
        ? parsed.theme
        : 'system';
      const aiTier: AiMode = parsed.aiTier === 'off' || parsed.aiTier === 'quick' || parsed.aiTier === 'classic'
        ? parsed.aiTier
        : parsed.aiTier === 'scholar' || parsed.aiTier === 'research'
          ? 'classic'
          : DEFAULT_SETTINGS.aiTier;
      const settings = {
        ...DEFAULT_SETTINGS,
        ...parsed,
        theme,
        aiTier,
        alwaysHighlightNavigationLabels: shouldApplyNavigationHighlightDefault
          ? true
          : parsed.alwaysHighlightNavigationLabels ?? DEFAULT_SETTINGS.alwaysHighlightNavigationLabels,
      };
      if (
        parsed.theme !== theme ||
        parsed.aiTier !== aiTier ||
        shouldApplyNavigationHighlightDefault
      ) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
      }
      if (shouldApplyNavigationHighlightDefault) {
        localStorage.setItem(NAVIGATION_HIGHLIGHT_DEFAULT_MIGRATION_KEY, '1');
      }
      return settings;
    }
    localStorage.setItem(NAVIGATION_HIGHLIGHT_DEFAULT_MIGRATION_KEY, '1');
  } catch { /* ignore */ }
  return DEFAULT_SETTINGS;
}

export function useSettings() {
  const [settings, setSettingsState] = useState<AppSettings>(loadSettings);

  const updateSettings = useCallback((updates: Partial<AppSettings>) => {
    setSettingsState(prev => {
      const next = { ...prev, ...updates };
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);

  return { settings, updateSettings };
}
