import { useState, useRef, useCallback, useEffect } from 'react';

export interface AudioFeatures {
  rms: number;
  zcr: number;         // zero-crossing rate
  timestamp: number;   // milliseconds from start
}

interface UseAudioFeaturesOptions {
  /** Buffer size for analysis (default: 2048) */
  bufferSize?: number;
  /** How often to analyze in ms (default: 50) */
  intervalMs?: number;
}

interface AudioFeaturesState {
  isActive: boolean;
  /** Real-time RMS energy level (0 to ~1) */
  currentRms: number;
  /** All captured features since start */
  features: AudioFeatures[];
  /** Start capturing from microphone */
  start: () => Promise<void>;
  /** Stop capturing */
  stop: () => void;
}

/**
 * Real-time audio feature extraction from the microphone.
 * Uses Web Audio API AnalyserNode for basic feature extraction
 * (RMS energy, zero-crossing rate) without external dependencies.
 */
export function useAudioFeatures(opts: UseAudioFeaturesOptions = {}): AudioFeaturesState {
  const { bufferSize = 2048, intervalMs = 50 } = opts;

  const [isActive, setIsActive] = useState(false);
  const [currentRms, setCurrentRms] = useState(0);
  const featuresRef = useRef<AudioFeatures[]>([]);
  const [features, setFeatures] = useState<AudioFeatures[]>([]);

  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef(0);

  const extractFeatures = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser) return;

    const dataArray = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(dataArray);

    // RMS (Root Mean Square) — volume/energy level
    let sumSquares = 0;
    let zeroCrossings = 0;
    for (let i = 0; i < dataArray.length; i++) {
      sumSquares += dataArray[i] * dataArray[i];
      if (i > 0 && ((dataArray[i] >= 0 && dataArray[i - 1] < 0) || (dataArray[i] < 0 && dataArray[i - 1] >= 0))) {
        zeroCrossings++;
      }
    }
    const rms = Math.sqrt(sumSquares / dataArray.length);
    const zcr = zeroCrossings / dataArray.length;

    const feature: AudioFeatures = {
      rms,
      zcr,
      timestamp: performance.now() - startTimeRef.current,
    };

    featuresRef.current.push(feature);
    setCurrentRms(rms);
  }, []);

  const start = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const audioContext = new AudioContext();
      audioContextRef.current = audioContext;

      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = bufferSize;
      source.connect(analyser);
      analyserRef.current = analyser;

      featuresRef.current = [];
      startTimeRef.current = performance.now();
      setIsActive(true);

      // Extract features at regular intervals
      intervalRef.current = setInterval(extractFeatures, intervalMs);
    } catch {
      setIsActive(false);
    }
  }, [bufferSize, intervalMs, extractFeatures]);

  const stop = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close();
      audioContextRef.current = null;
    }
    analyserRef.current = null;
    setIsActive(false);
    setCurrentRms(0);
    setFeatures([...featuresRef.current]);
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      if (streamRef.current) streamRef.current.getTracks().forEach(t => t.stop());
      if (audioContextRef.current) audioContextRef.current.close();
    };
  }, []);

  return {
    isActive,
    currentRms,
    features,
    start,
    stop,
  };
}
