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
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center overflow-hidden bg-[linear-gradient(180deg,#f0fdf7_0%,#d9f5e7_100%)] p-3"
      data-first-run-onboarding
    >
      <div aria-hidden="true" className="absolute -left-20 top-[8%] h-64 w-64 rounded-full bg-emerald-200/45 blur-3xl" />
      <div aria-hidden="true" className="absolute -right-24 top-[30%] h-72 w-72 rounded-full bg-teal-200/40 blur-3xl" />
      <svg aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[28%] w-full" viewBox="0 0 1000 300" preserveAspectRatio="none">
        <defs>
          <linearGradient id="onboardingWave" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#a7dfc4" />
            <stop offset="100%" stopColor="#54ba91" />
          </linearGradient>
        </defs>
        <path d="M0 120 Q340 10 640 150 T1000 90 V300 H0 Z" fill="url(#onboardingWave)" opacity="0.78" />
      </svg>

      <section className="relative z-10 w-full max-w-lg overflow-hidden rounded-[28px] border border-white/80 bg-white/90 shadow-2xl shadow-emerald-950/15 backdrop-blur-xl">
        <div className="px-6 pb-4 pt-7 text-center">
          <img
            src="/icon-192.png"
            alt=""
            className="mx-auto mb-4 h-16 w-16 rounded-2xl shadow-lg shadow-emerald-950/20"
          />
          <h1 className="text-2xl font-bold text-emerald-900">Mushaf Al-Qari</h1>
        </div>

        <div className="space-y-3 p-5">
          <h2 className="pb-1 text-center text-lg font-bold text-emerald-950">
            Choose how you would like to read
          </h2>
          <button
            type="button"
            onClick={() => chooseView('mushaf')}
            className="flex min-h-[88px] w-full items-center gap-4 rounded-2xl border-2 border-emerald-200 bg-white p-4 text-left shadow-sm transition hover:border-emerald-500 hover:bg-emerald-50 active:scale-[0.99]"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">▣</span>
            <span>
              <span className="block text-lg font-semibold text-gray-900">Mushaf view</span>
              <span className="block text-sm leading-relaxed text-gray-500">Authentic Madinah Mushaf layout</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => chooseView('flowing')}
            className="flex min-h-[88px] w-full items-center gap-4 rounded-2xl border-2 border-emerald-100 bg-white p-4 text-left shadow-sm transition hover:border-emerald-500 hover:bg-emerald-50 active:scale-[0.99]"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-2xl text-emerald-700">ا</span>
            <span>
              <span className="block text-lg font-semibold text-gray-900">Free-flowing large text</span>
              <span className="block text-sm leading-relaxed text-gray-500">Better suited to smaller screens</span>
            </span>
          </button>
        </div>
      </section>
    </div>
  );
}
