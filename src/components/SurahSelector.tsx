import { useSurahList } from '../hooks/useQuran';
import { useNavigate } from 'react-router-dom';

export function SurahSelector() {
  const { surahs, loading, error } = useSurahList();
  const navigate = useNavigate();

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="w-10 h-10 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-gray-500">Loading Surahs…</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-red-500">Error: {error}</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-emerald-50 py-10 px-4" dir="ltr">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-3xl font-bold text-emerald-800 mb-2 text-center">
          Quran Recitation
        </h1>
        <p className="text-center text-gray-500 mb-8">
          Select a Surah to begin. All verses are hidden — recite to reveal them.
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {surahs.map((s) => (
            <button
              key={s.number}
              onClick={() => navigate(`/recite/${s.number}`)}
              className="flex flex-col items-center p-3 bg-white rounded-xl shadow-sm border border-emerald-100 hover:border-emerald-400 hover:shadow-md transition-all text-left"
            >
              <span className="text-xs font-semibold text-emerald-600 mb-1">
                {s.number}
              </span>
              <span className="text-xl font-arabic text-gray-800 mb-1" dir="rtl">
                {s.name}
              </span>
              <span className="text-xs text-gray-500 truncate w-full text-center">
                {s.englishName}
              </span>
              <span className="text-xs text-gray-400 mt-0.5">
                {s.numberOfAyahs} verses · {s.revelationType}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
