import type { SpeechStatus } from '../hooks/useSpeechRecognition';

interface MicButtonProps {
  status: SpeechStatus;
  onStart: () => void;
  onStop: () => void;
}

const statusConfig: Record<SpeechStatus, { label: string; bg: string; ring: string }> = {
  idle: { label: 'Start Reciting', bg: 'bg-emerald-600 hover:bg-emerald-700', ring: '' },
  listening: { label: 'Stop', bg: 'bg-red-500 hover:bg-red-600', ring: 'ring-4 ring-red-300 animate-pulse' },
  error: { label: 'Retry', bg: 'bg-orange-500 hover:bg-orange-600', ring: '' },
  unsupported: { label: 'Not Supported', bg: 'bg-gray-400 cursor-not-allowed', ring: '' },
};

export function MicButton({ status, onStart, onStop }: MicButtonProps) {
  const cfg = statusConfig[status];
  const isListening = status === 'listening';

  return (
    <button
      onClick={isListening ? onStop : onStart}
      disabled={status === 'unsupported'}
      className={`fixed bottom-8 right-8 z-50 flex items-center gap-2 px-5 py-3 rounded-full text-white font-semibold shadow-lg transition-all ${cfg.bg} ${cfg.ring}`}
    >
      {/* Mic icon SVG */}
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="currentColor"
        className="w-5 h-5"
      >
        {isListening ? (
          // Stop square
          <rect x="6" y="6" width="12" height="12" rx="2" />
        ) : (
          // Mic path
          <path d="M12 1a4 4 0 0 1 4 4v6a4 4 0 0 1-8 0V5a4 4 0 0 1 4-4zm6.364 9.364a.75.75 0 0 1 1.5 0A7.5 7.5 0 0 1 12.75 17.93V21h2.25a.75.75 0 0 1 0 1.5h-6a.75.75 0 0 1 0-1.5H11.25v-3.07A7.5 7.5 0 0 1 4.136 10.364a.75.75 0 0 1 1.5 0 6 6 0 0 0 12 0z" />
        )}
      </svg>
      <span dir="ltr">{cfg.label}</span>
    </button>
  );
}
