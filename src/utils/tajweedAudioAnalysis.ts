/**
 * Tajweed audio analysis — Madd (prolongation) duration detection.
 * Uses basic audio features (RMS energy) to measure sustained vowel duration
 * and compare against expected Madd beat thresholds.
 *
 * This is the most feasible client-side Tajweed audio check
 * since it doesn't require a custom ML model.
 */

export type MaddType = 'tabii' | 'wajib_muttasil' | 'jaiz_munfasil' | 'lazim';

export interface MaddThreshold {
  type: MaddType;
  label: string;
  minMs: number;
  maxMs: number;
  beats: string;
}

/**
 * Expected Madd durations at a typical moderate recitation speed (~80-100 BPM).
 * One "beat" ≈ 200-250ms.
 */
export const MADD_THRESHOLDS: MaddThreshold[] = [
  { type: 'tabii', label: 'Madd Tabii', minMs: 350, maxMs: 700, beats: '2' },
  { type: 'wajib_muttasil', label: 'Madd Wajib Muttasil', minMs: 700, maxMs: 1100, beats: '4-5' },
  { type: 'jaiz_munfasil', label: 'Madd Jaiz Munfasil', minMs: 350, maxMs: 1100, beats: '2-5' },
  { type: 'lazim', label: 'Madd Lazim', minMs: 1000, maxMs: 2000, beats: '6' },
];

export type MaddFeedback = 'too_short' | 'correct' | 'too_long';

export interface MaddAnalysisResult {
  type: MaddType;
  measuredMs: number;
  expectedMinMs: number;
  expectedMaxMs: number;
  feedback: MaddFeedback;
}

/** Evaluate a measured vowel duration against the expected Madd threshold */
export function evaluateMaddDuration(
  type: MaddType,
  measuredMs: number,
): MaddAnalysisResult {
  const threshold = MADD_THRESHOLDS.find(t => t.type === type)!;
  let feedback: MaddFeedback = 'correct';

  if (measuredMs < threshold.minMs * 0.8) {
    feedback = 'too_short';
  } else if (measuredMs > threshold.maxMs * 1.2) {
    feedback = 'too_long';
  }

  return {
    type,
    measuredMs,
    expectedMinMs: threshold.minMs,
    expectedMaxMs: threshold.maxMs,
    feedback,
  };
}

/**
 * Simple voiced segment detector using RMS energy.
 *
 * Analyzes an array of RMS values (one per audio frame, e.g., every 23ms at 512 buffer / 22050 Hz)
 * and identifies voiced segments (sustained sound above the threshold).
 *
 * @param rmsValues - Array of RMS values from audio analysis
 * @param frameDurationMs - Duration of each frame in milliseconds
 * @param rmsThreshold - Minimum RMS to consider as voiced (default: 0.02)
 * @param minDurationMs - Minimum segment duration to report (default: 200ms)
 */
export function detectVoicedSegments(
  rmsValues: number[],
  frameDurationMs: number,
  rmsThreshold = 0.02,
  minDurationMs = 200,
): { startMs: number; endMs: number; durationMs: number }[] {
  const segments: { startMs: number; endMs: number; durationMs: number }[] = [];
  let segStart = -1;

  for (let i = 0; i < rmsValues.length; i++) {
    const isVoiced = rmsValues[i] >= rmsThreshold;

    if (isVoiced && segStart === -1) {
      segStart = i;
    } else if (!isVoiced && segStart !== -1) {
      const startMs = segStart * frameDurationMs;
      const endMs = i * frameDurationMs;
      const durationMs = endMs - startMs;
      if (durationMs >= minDurationMs) {
        segments.push({ startMs, endMs, durationMs });
      }
      segStart = -1;
    }
  }

  // Handle segment that extends to the end
  if (segStart !== -1) {
    const startMs = segStart * frameDurationMs;
    const endMs = rmsValues.length * frameDurationMs;
    const durationMs = endMs - startMs;
    if (durationMs >= minDurationMs) {
      segments.push({ startMs, endMs, durationMs });
    }
  }

  return segments;
}
