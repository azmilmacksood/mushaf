import { useMemo, type FC, type ReactNode } from 'react';
import { detectTajweedRules, TAJWEED_RULES } from '../utils/tajweedRules';
import type { TajweedAnnotation, TajweedRule } from '../utils/tajweedRules';

interface TajweedTextProps {
  text: string;
  enabled?: boolean;
  className?: string;
  dir?: string;
}

/**
 * Renders Arabic verse text with color-coded Tajweed rule annotations.
 * When disabled, renders plain text.
 */
export const TajweedText: FC<TajweedTextProps> = ({ text, enabled = true, className = '', dir = 'rtl' }) => {
  const annotations = useMemo(() => {
    if (!enabled || !text) return [];
    return detectTajweedRules(text);
  }, [text, enabled]);

  if (!enabled || annotations.length === 0) {
    return <span className={className} dir={dir}>{text}</span>;
  }

  return (
    <span className={className} dir={dir}>
      {renderAnnotatedText(text, annotations)}
    </span>
  );
};

/** Build React elements with color-coded spans for annotated characters */
function renderAnnotatedText(text: string, annotations: TajweedAnnotation[]): ReactNode[] {
  const elements: ReactNode[] = [];
  let lastIndex = 0;

  for (const ann of annotations) {
    // Add un-annotated text before this annotation
    if (ann.startIndex > lastIndex) {
      elements.push(text.slice(lastIndex, ann.startIndex));
    }

    const ruleInfo = TAJWEED_RULES[ann.rule];
    const annotatedText = text.slice(ann.startIndex, ann.endIndex);

    elements.push(
      <span
        key={`${ann.startIndex}-${ann.rule}`}
        style={{ color: ruleInfo.color }}
        title={`${ruleInfo.label} (${ruleInfo.arabicLabel})`}
        className="tajweed-highlight"
      >
        {annotatedText}
      </span>
    );

    lastIndex = ann.endIndex;
  }

  // Add remaining text
  if (lastIndex < text.length) {
    elements.push(text.slice(lastIndex));
  }

  return elements;
}

// ── Tajweed Legend ────────────────────────────────────────────────────────────

interface TajweedLegendProps {
  activeRules?: TajweedRule[];
  compact?: boolean;
}

/** Displays a color legend for Tajweed rules */
export const TajweedLegend: FC<TajweedLegendProps> = ({ activeRules, compact = false }) => {
  const rules = activeRules
    ? activeRules.map(r => TAJWEED_RULES[r])
    : Object.values(TAJWEED_RULES);

  if (compact) {
    return (
      <div className="flex flex-wrap gap-1.5">
        {rules.map(r => (
          <span
            key={r.rule}
            className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-gray-100 dark:bg-stone-700"
            title={r.description}
          >
            <span
              className="w-2 h-2 rounded-full inline-block"
              style={{ backgroundColor: r.color }}
            />
            <span className="text-gray-600 dark:text-gray-300">{r.label}</span>
          </span>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-1">
      {rules.map(r => (
        <div key={r.rule} className="flex items-start gap-2 text-xs">
          <span
            className="w-3 h-3 rounded-sm mt-0.5 shrink-0"
            style={{ backgroundColor: r.color }}
          />
          <div>
            <span className="font-medium text-gray-700 dark:text-gray-200">{r.label}</span>
            <span className="text-gray-400 mx-1">·</span>
            <span className="font-arabic text-gray-500 dark:text-gray-400">{r.arabicLabel}</span>
            <p className="text-gray-400 dark:text-gray-500 text-[10px] leading-tight mt-0.5">{r.description}</p>
          </div>
        </div>
      ))}
    </div>
  );
};
