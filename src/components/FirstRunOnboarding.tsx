import type { ViewMode } from '../hooks/useSettings';

interface FirstRunOnboardingProps {
  onChooseView: (viewMode: ViewMode) => void;
  onComplete: () => void;
}

export function FirstRunOnboarding({ onChooseView, onComplete }: FirstRunOnboardingProps) {
  const chooseView = (viewMode: ViewMode) => {
    onChooseView(viewMode);
    onComplete();
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/45 p-3 backdrop-blur-sm sm:items-center" data-first-run-onboarding>
      <section className="w-full max-w-lg overflow-hidden rounded-[28px] border border-white/30 bg-stone-50 shadow-2xl dark:border-stone-700 dark:bg-stone-900">
        <div className="bg-emerald-700 px-6 py-7 text-center text-white">
          <img
            src="/icon-192.png"
            alt=""
            className="mx-auto mb-4 h-16 w-16 rounded-2xl shadow-lg shadow-emerald-950/20"
          />
          <h1 className="text-2xl font-bold">Mushaf Al-Qari</h1>
          <p lang="ar" dir="rtl" className="mt-3 text-xl font-semibold leading-relaxed text-emerald-50">
            السلام عليكم ورحمة الله وبركاته
          </p>
        </div>

        <div className="space-y-3 p-5">
          <h2 className="pb-1 text-center text-lg font-bold text-gray-900 dark:text-gray-100">
            Choose how you would like to read
          </h2>
          <button
            type="button"
            onClick={() => chooseView('mushaf')}
            className="flex min-h-[88px] w-full items-center gap-4 rounded-2xl border-2 border-emerald-200 bg-white p-4 text-left transition hover:border-emerald-500 hover:bg-emerald-50 active:scale-[0.99] dark:border-emerald-900 dark:bg-stone-800 dark:hover:bg-emerald-950/30"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300">▣</span>
            <span>
              <span className="block text-lg font-semibold text-gray-900 dark:text-gray-100">Mushaf view</span>
              <span className="block text-sm leading-relaxed text-gray-500 dark:text-gray-400">Authentic Madinah Mushaf layout</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => chooseView('flowing')}
            className="flex min-h-[88px] w-full items-center gap-4 rounded-2xl border-2 border-gray-200 bg-white p-4 text-left transition hover:border-emerald-500 hover:bg-emerald-50 active:scale-[0.99] dark:border-stone-700 dark:bg-stone-800 dark:hover:bg-emerald-950/30"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-2xl text-emerald-700 dark:bg-stone-700 dark:text-emerald-300">ا</span>
            <span>
              <span className="block text-lg font-semibold text-gray-900 dark:text-gray-100">Free-flowing large text</span>
              <span className="block text-sm leading-relaxed text-gray-500 dark:text-gray-400">Better suited to smaller screens</span>
            </span>
          </button>
        </div>
      </section>
    </div>
  );
}
