import { useState, useCallback } from 'react';

export interface StudyPlan {
  startDate: string; // ISO date string
  dailyPages: number;
  completedDays: Record<string, boolean>; // date string -> completed
}

const TOTAL_PAGES = 604;
const STORAGE_KEY = 'quran-study-plan';

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function daysBetween(a: string, b: string): number {
  const msDay = 86400000;
  return Math.round((new Date(b).getTime() - new Date(a).getTime()) / msDay);
}

function loadPlan(): StudyPlan | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function savePlan(plan: StudyPlan | null) {
  try {
    if (plan) localStorage.setItem(STORAGE_KEY, JSON.stringify(plan));
    else localStorage.removeItem(STORAGE_KEY);
  } catch { /* */ }
}

export function useStudyPlan() {
  const [plan, setPlan] = useState<StudyPlan | null>(loadPlan);

  const createPlan = useCallback((durationDays: number) => {
    const newPlan: StudyPlan = {
      startDate: todayStr(),
      dailyPages: Math.ceil(TOTAL_PAGES / durationDays),
      completedDays: {},
    };
    setPlan(newPlan);
    savePlan(newPlan);
  }, []);

  const markTodayComplete = useCallback(() => {
    setPlan((prev) => {
      if (!prev) return prev;
      const updated = { ...prev, completedDays: { ...prev.completedDays, [todayStr()]: true } };
      savePlan(updated);
      return updated;
    });
  }, []);

  const resetPlan = useCallback(() => {
    setPlan(null);
    savePlan(null);
  }, []);

  // Compute derived state
  const today = todayStr();
  const dayNumber = plan ? daysBetween(plan.startDate, today) + 1 : 0;
  const totalDays = plan ? Math.ceil(TOTAL_PAGES / plan.dailyPages) : 0;
  const completedCount = plan ? Object.keys(plan.completedDays).length : 0;
  const isTodayComplete = plan ? !!plan.completedDays[today] : false;

  // Calculate streak (consecutive completed days ending today or yesterday)
  let streak = 0;
  if (plan) {
    const d = new Date(today);
    while (true) {
      const ds = d.toISOString().slice(0, 10);
      if (plan.completedDays[ds]) {
        streak++;
        d.setDate(d.getDate() - 1);
      } else {
        break;
      }
    }
  }

  // Today's page range
  const todayStartPage = plan ? Math.min((dayNumber - 1) * plan.dailyPages + 1, TOTAL_PAGES) : 0;
  const todayEndPage = plan ? Math.min(dayNumber * plan.dailyPages, TOTAL_PAGES) : 0;

  return {
    plan,
    createPlan,
    markTodayComplete,
    resetPlan,
    dayNumber,
    totalDays,
    completedCount,
    isTodayComplete,
    streak,
    todayStartPage,
    todayEndPage,
  };
}
