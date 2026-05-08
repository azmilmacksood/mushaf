interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const shortcuts = [
  { keys: ['←', '→'], description: 'Navigate pages (previous / next)' },
  { keys: ['↑', '↓'], description: 'Navigate pages (previous / next)' },
  { keys: ['Esc'], description: 'Exit fullscreen mode' },
  { keys: ['?'], description: 'Toggle this help dialog' },
];

export function KeyboardShortcutsModal({ open, onClose }: KeyboardShortcutsModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-stone-800 rounded-xl shadow-2xl max-w-md w-full mx-4 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-emerald-800 text-white px-5 py-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-wide">Keyboard Shortcuts</h2>
          <button
            onClick={onClose}
            className="text-emerald-200 hover:text-white p-1"
            title="Close"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
              <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
            </svg>
          </button>
        </div>
        <div className="px-5 py-4 space-y-3">
          {shortcuts.map((s, i) => (
            <div key={i} className="flex items-center justify-between gap-4">
              <span className="text-sm text-stone-600 dark:text-stone-300">{s.description}</span>
              <div className="flex gap-1 shrink-0">
                {s.keys.map((k) => (
                  <kbd
                    key={k}
                    className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 bg-stone-100 dark:bg-stone-700 border border-stone-300 dark:border-stone-600 rounded text-xs font-mono text-stone-700 dark:text-stone-200 shadow-sm"
                  >
                    {k}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>
        <div className="px-5 py-3 bg-stone-50 dark:bg-stone-700 border-t border-stone-200 dark:border-stone-600 text-xs text-stone-400 dark:text-stone-300 text-center">
          Press <kbd className="px-1 py-0.5 bg-stone-100 dark:bg-stone-600 border border-stone-300 dark:border-stone-500 rounded text-[10px] font-mono">?</kbd> or <kbd className="px-1 py-0.5 bg-stone-100 dark:bg-stone-600 border border-stone-300 dark:border-stone-500 rounded text-[10px] font-mono">Esc</kbd> to close
        </div>
      </div>
    </div>
  );
}
