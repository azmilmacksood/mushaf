import { useState, useCallback, useRef, useEffect, lazy, Suspense } from 'react';
import { AI_TIER_INFO } from '../hooks/useSettings';
import type { AiMode } from '../hooks/useSettings';
import { getCachedResponse, setCachedResponse } from '../utils/aiCache';
import { Capacitor } from '@capacitor/core';
import { CapacitorHttp } from '@capacitor/core';

const Markdown = lazy(() => import('react-markdown'));

const mdComponents = {
  a: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-emerald-600 dark:text-emerald-400 underline" {...props}>{children}</a>
  ),
};

const AI_FUNCTION_URL = import.meta.env.VITE_AI_FUNCTION_URL || 'https://quran-ai-func.azurewebsites.net/api/ask';
const AI_PING_URL = AI_FUNCTION_URL.replace(/\/ask$/, '/ping');

const APP_URL = 'https://quran.alqari.no';
const SHARE_ATTRIBUTION = '\n\n— Shared via Mushaf Al-Qari';
const SHARE_FOOTER = `${SHARE_ATTRIBUTION}\n${APP_URL}`;
const DAILY_LIMIT_MESSAGE = 'Your daily AI request limit has been reached. Please try again tomorrow.';
const DAILY_LIMIT_STORAGE_PREFIX = 'quran-ai-daily-limit';

function getLocalDateKey(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function getDailyLimitStorageKey(tier: string): string {
  return `${DAILY_LIMIT_STORAGE_PREFIX}:${tier}`;
}

function hasReachedDailyLimit(tier: string): boolean {
  if (tier === 'quick') return false;
  try {
    return localStorage.getItem(getDailyLimitStorageKey(tier)) === getLocalDateKey();
  } catch {
    return false;
  }
}

/** Convert markdown to clean plain text for sharing */
function mdToPlainText(md: string): string {
  return md
    .replace(/^#{1,6}\s+/gm, '')          // headings
    .replace(/\*\*(.+?)\*\*/g, '$1')      // bold
    .replace(/\*(.+?)\*/g, '$1')          // italic
    .replace(/_(.+?)_/g, '$1')            // italic alt
    .replace(/~~(.+?)~~/g, '$1')          // strikethrough
    .replace(/`(.+?)`/g, '$1')            // inline code
    .replace(/^\s*[-*+]\s+/gm, '• ')      // unordered lists
    .replace(/^\s*\d+\.\s+/gm, (m) => m)  // keep numbered lists
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // links
    .replace(/\n{3,}/g, '\n\n')           // collapse extra newlines
    .trim();
}

interface AiChatProps {
  verseKey?: string;
  verseText?: string;
  translation?: string;
  surahName?: string;
  tier?: Exclude<AiMode, 'off'>;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  tier?: string;
}

export function AiChat({ verseKey, verseText, translation, surahName, tier = 'quick' }: AiChatProps) {
  const backendTier = tier === 'classic' ? 'scholar' : 'quick';
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [followUps, setFollowUps] = useState<string[]>([]);
  const [typingText, setTypingText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [actualTier, setActualTier] = useState<string | null>(null);
  const [remainingScholar, setRemainingScholar] = useState<number | null>(null);
  const [dailyLimitReached, setDailyLimitReached] = useState(() => hasReachedDailyLimit(backendTier));
  const [fontScale, setFontScale] = useState(() => {
    try { return Number(localStorage.getItem('quran-ai-font-scale')) || 1.15; } catch { return 1.15; }
  });
  const fullTextRef = useRef('');
  const streamingRef = useRef(false); // true when using SSE streaming (skip typing animation)
  const tierRef = useRef(backendTier);

  // Clear chat when verse context changes
  useEffect(() => {
    setMessages([]);
    setFollowUps([]);
    setInput('');
    setTypingText('');
    setIsTyping(false);
    setActualTier(null);
  }, [verseKey, surahName]);

  // Keep tier ref in sync; clear chat when tier changes
  useEffect(() => {
    if (tierRef.current !== backendTier) {
      setMessages([]);
      setFollowUps([]);
      setInput('');
      setTypingText('');
      setIsTyping(false);
      setActualTier(null);
      setRemainingScholar(null);
      setDailyLimitReached(hasReachedDailyLimit(backendTier));
    }
    tierRef.current = backendTier;
  }, [backendTier]);

  useEffect(() => {
    try { localStorage.setItem('quran-ai-font-scale', String(fontScale)); } catch { /* ignore */ }
  }, [fontScale]);

  useEffect(() => {
    if (!dailyLimitReached) return;
    const now = new Date();
    const nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const timer = setTimeout(() => setDailyLimitReached(false), nextDay.getTime() - now.getTime());
    return () => clearTimeout(timer);
  }, [dailyLimitReached]);

  const markDailyLimitReached = useCallback(() => {
    setDailyLimitReached(true);
    if (tierRef.current === 'quick') return;
    try {
      localStorage.setItem(getDailyLimitStorageKey(tierRef.current), getLocalDateKey());
    } catch { /* ignore */ }
  }, []);

  // Warmup ping to prevent Azure Function cold start
  useEffect(() => {
    fetch(AI_PING_URL, { method: 'GET', mode: 'no-cors' }).catch(() => {});
  }, []);

  // Typing animation effect
  useEffect(() => {
    if (!isTyping || streamingRef.current) return; // Skip animation during SSE streaming
    const fullText = fullTextRef.current;
    const usedTier = actualTier;
    let index = 0;
    const chunkSize = 3;
    const interval = setInterval(() => {
      index += chunkSize;
      if (index >= fullText.length) {
        setTypingText(fullText);
        setIsTyping(false);
        setMessages(prev => [...prev, { role: 'assistant', content: fullText, tier: usedTier ?? undefined }]);
        clearInterval(interval);
      } else {
        setTypingText(fullText.slice(0, index));
      }
    }, 15);
    return () => clearInterval(interval);
  }, [isTyping, actualTier]);

  const sendMessage = useCallback(async (directPrompt?: string) => {
    const question = (directPrompt || input).trim();
    if (!question || loading || dailyLimitReached) return;

    setInput('');
    setMessages(prev => [...prev, { role: 'user', content: question }]);
    setLoading(true);
    setFollowUps([]);

    try {
      // Check cache first
      const cached = getCachedResponse(question, verseKey, tierRef.current);
      if (cached) {
        if (cached.actualTier) setActualTier(cached.actualTier);
        fullTextRef.current = cached.answer;
        setTypingText('');
        setIsTyping(true);
        if (cached.followUps && cached.followUps.length > 0) {
          setFollowUps(cached.followUps);
        }
        setLoading(false);
        return;
      }

      const payload = {
        question,
        verseKey,
        verseText,
        translation,
        tier: tierRef.current,
        // Limit history to last 4 messages to reduce token count and latency
        history: messages.slice(-4).map(m => ({ role: m.role, content: m.content })),
      };

      if (Capacitor.isNativePlatform()) {
        // Native: no streaming support, use regular POST
        const nativeRes = await CapacitorHttp.post({
          url: AI_FUNCTION_URL,
          headers: { 'Content-Type': 'application/json' },
          data: payload,
        });
        if (nativeRes.status === 429) {
          markDailyLimitReached();
          throw new Error(DAILY_LIMIT_MESSAGE);
        }
        if (nativeRes.status < 200 || nativeRes.status >= 300) throw new Error('Failed to get response');
        // Native gets SSE text — parse it
        const text = typeof nativeRes.data === 'string' ? nativeRes.data : JSON.stringify(nativeRes.data);
        let fullAnswer = '';
        let followUpsResult: string[] = [];
        let resTier: string | undefined;
        let resRemaining: number | undefined;
        for (const line of text.split('\n')) {
          if (!line.startsWith('data: ')) continue;
          try {
            const evt = JSON.parse(line.slice(6));
            if (evt.token) fullAnswer += evt.token;
            if (evt.done) {
              followUpsResult = evt.followUps || [];
              resTier = evt.actualTier;
              resRemaining = evt.remainingScholar;
            }
          } catch { /* skip malformed lines */ }
        }
        // Strip >>>FOLLOWUP: lines from display text
        const cleanedAnswer = fullAnswer
          .split('\n')
          .filter(l => !l.trimStart().startsWith('>>>FOLLOWUP:'))
          .join('\n')
          .replace(/\n{2,}$/, '\n');
        setCachedResponse(question, verseKey, tierRef.current, cleanedAnswer, followUpsResult, resTier);
        if (resTier) setActualTier(resTier);
        if (resRemaining != null) setRemainingScholar(resRemaining);
        if (resRemaining === 0 && tierRef.current !== 'quick') markDailyLimitReached();
        fullTextRef.current = cleanedAnswer;
        setTypingText('');
        setIsTyping(true);
        if (followUpsResult.length > 0) setFollowUps(followUpsResult);
      } else {
        // Web: use streaming fetch for real-time token display
        const res = await fetch(AI_FUNCTION_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        if (res.status === 429) {
          markDailyLimitReached();
          throw new Error(DAILY_LIMIT_MESSAGE);
        }
        if (!res.ok) throw new Error('Failed to get response');

        // Stream tokens as they arrive
        const reader = res.body?.getReader();
        const decoder = new TextDecoder();
        let fullAnswer = '';
        let followUpsResult: string[] = [];
        let resTier: string | undefined;
        let resRemaining: number | undefined;
        let buffer = '';

        if (reader) {
          setLoading(false); // Hide loading spinner, show streaming text
          streamingRef.current = true;
          setIsTyping(true); // Show typing bubble for streamed content
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() || ''; // Keep incomplete line in buffer
            for (const line of lines) {
              if (!line.startsWith('data: ')) continue;
              try {
                const evt = JSON.parse(line.slice(6));
                if (evt.token) {
                  fullAnswer += evt.token;
                  // Strip >>>FOLLOWUP: lines from live display
                  const displayText = fullAnswer.split('\n').filter(l => !l.trimStart().startsWith('>>>FOLLOWUP:')).join('\n');
                  setTypingText(displayText);
                }
                if (evt.done) {
                  followUpsResult = evt.followUps || [];
                  resTier = evt.actualTier;
                  resRemaining = evt.remainingScholar;
                }
              } catch { /* skip malformed */ }
            }
          }
          // Process any remaining buffer after stream ends
          if (buffer.startsWith('data: ')) {
            try {
              const evt = JSON.parse(buffer.slice(6));
              if (evt.token) fullAnswer += evt.token;
              if (evt.done) {
                followUpsResult = evt.followUps || [];
                resTier = evt.actualTier;
                resRemaining = evt.remainingScholar;
              }
            } catch { /* skip */ }
          }
        }

        // Strip >>>FOLLOWUP: lines and trailing follow-up questions from display text
        const cleanedAnswer = fullAnswer
          .split('\n')
          .filter(l => !l.trimStart().startsWith('>>>FOLLOWUP:'))
          .join('\n')
          .replace(/\n{2,}$/, '\n');

        setCachedResponse(question, verseKey, tierRef.current, cleanedAnswer, followUpsResult, resTier);
        if (resTier) setActualTier(resTier);
        if (resRemaining != null) setRemainingScholar(resRemaining);
        if (resRemaining === 0 && tierRef.current !== 'quick') markDailyLimitReached();
        // Add completed message
        streamingRef.current = false;
        setIsTyping(false);
        setTypingText('');
        setMessages(prev => [...prev, { role: 'assistant', content: cleanedAnswer, tier: resTier ?? undefined }]);
        if (followUpsResult.length > 0) setFollowUps(followUpsResult);
        return; // Skip the finally setLoading(false) — already done
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Sorry, I was unable to process your question. Please try again.';
      if (message !== DAILY_LIMIT_MESSAGE) {
        setMessages(prev => [...prev, { role: 'assistant', content: message }]);
      }
    } finally {
      setLoading(false);
    }
  }, [input, loading, dailyLimitReached, verseKey, verseText, translation, markDailyLimitReached]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }, [sendMessage]);

  // Context-aware prompt suggestions
  const samplePrompts = verseKey
    ? [
        `What is the meaning of verse ${verseKey}?`,
        `What is the historical context of verse ${verseKey}?`,
        "Explain the Arabic words in this verse",
        "What do scholars say in tafsir about this verse?",
        "How does this verse relate to surrounding verses?",
      ]
    : surahName
    ? [
        `What is the main theme of Surah ${surahName}?`,
        `Why was Surah ${surahName} revealed?`,
        `What lessons can we learn from Surah ${surahName}?`,
        `How does Surah ${surahName} relate to other surahs?`,
        `Summarize the key topics in Surah ${surahName}`,
      ]
    : [
        "What are the main themes of the Quran?",
        "How many surahs are in the Quran and how are they organized?",
        "What is the significance of Surah Al-Fatiha?",
        "What does the Quran say about patience?",
        "What are the most frequently mentioned prophets in the Quran?",
      ];

  const tierInfo = AI_TIER_INFO[tier];
  const modeLabel = tier === 'quick'
    ? `${tierInfo.label} mode`
    : remainingScholar != null
      ? `${tierInfo.label} mode (${remainingScholar} ${remainingScholar === 1 ? 'response' : 'responses'} left)`
      : `${tierInfo.label} mode`;

  return (
    <div
      className="ai-chat flex flex-col h-full"
      style={{ '--ai-font-scale': fontScale } as React.CSSProperties}
    >
      {/* Context indicator */}
      {verseKey ? (
        <div className="px-3 py-2 border-b border-gray-200 dark:border-stone-600 bg-emerald-50 dark:bg-emerald-900/20 flex items-center justify-between gap-3">
          <div>
            <p className="text-sm text-emerald-700 dark:text-emerald-400 font-medium">
              Context: Verse {verseKey}
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{modeLabel}</p>
          </div>
          <AiFontControls fontScale={fontScale} onChange={setFontScale} />
        </div>
      ) : surahName ? (
        <div className="px-3 py-2 border-b border-gray-200 dark:border-stone-600 bg-emerald-50 dark:bg-emerald-900/20 flex items-center justify-between gap-3">
          <div>
            <p className="text-sm text-emerald-700 dark:text-emerald-400 font-medium">
              Context: Surah {surahName}
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{modeLabel}</p>
          </div>
          <AiFontControls fontScale={fontScale} onChange={setFontScale} />
        </div>
      ) : (
        <div className="px-3 py-1.5 border-b border-gray-200 dark:border-stone-600 bg-gray-50 dark:bg-stone-800/50 flex items-center justify-between gap-3">
          <p className="text-xs text-gray-500 dark:text-gray-400">{modeLabel}</p>
          <AiFontControls fontScale={fontScale} onChange={setFontScale} />
        </div>
      )}

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
        {dailyLimitReached && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 text-sm font-medium text-amber-800 dark:text-amber-300">
            {DAILY_LIMIT_MESSAGE}
          </div>
        )}
        {messages.length === 0 && (
          <div className="py-6">
            <div className="text-center text-gray-400 dark:text-gray-500 mb-4">
              <p className="text-2xl mb-2 text-emerald-500">✦</p>
              <p className="text-sm font-medium">Ask about the Quran</p>
              <p className="text-xs mt-1">Ask questions about verses, tafsir, context, or meanings.</p>
            </div>
            <div className="space-y-2 px-2">
              {samplePrompts.map((prompt) => (
                <button
                  key={prompt}
                  onClick={() => { sendMessage(prompt); }}
                  className="w-full min-h-[44px] text-left px-3 py-2 text-sm text-gray-600 dark:text-gray-300 bg-gray-50 dark:bg-stone-700/50 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-900/20 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors border border-gray-200 dark:border-stone-600"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((msg, i) => (
          <div
            key={i}
            className={[
              'max-w-[85%] rounded-lg px-3 py-2 text-sm leading-relaxed group relative',
              msg.role === 'user'
                ? 'ml-auto bg-emerald-600 text-white'
                : 'mr-auto bg-gray-100 dark:bg-stone-700 text-gray-800 dark:text-gray-200',
            ].join(' ')}
          >
          <div className={msg.role === 'assistant'
            ? 'ai-response prose dark:prose-invert max-w-none'
            : 'ai-question prose prose-sm prose-invert max-w-none'}
          >
            <Suspense fallback={<span>{msg.content}</span>}><Markdown components={mdComponents}>{msg.content}</Markdown></Suspense>
          </div>
          {msg.role === 'assistant' && (
            <div className="flex gap-1 mt-2 border-t border-gray-200/50 dark:border-stone-600/50 pt-1.5">
              <button
                onClick={() => { navigator.clipboard.writeText(mdToPlainText(msg.content) + SHARE_FOOTER); }}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-gray-500 dark:text-gray-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-gray-200 dark:hover:bg-stone-600 transition-colors"
                title="Copy"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4"><path d="M7 3.5A1.5 1.5 0 018.5 2h3.879a1.5 1.5 0 011.06.44l3.122 3.12A1.5 1.5 0 0117 6.622V12.5a1.5 1.5 0 01-1.5 1.5h-1v-3.379a3 3 0 00-.879-2.121L10.5 5.379A3 3 0 008.379 4.5H7v-1z" /><path d="M4.5 6A1.5 1.5 0 003 7.5v9A1.5 1.5 0 004.5 18h7a1.5 1.5 0 001.5-1.5v-5.879a1.5 1.5 0 00-.44-1.06L9.44 6.439A1.5 1.5 0 008.378 6H4.5z" /></svg>
              </button>
              {typeof navigator.share === 'function' && (
                <button
                  onClick={() => {
                    navigator.share({
                      title: 'Mushaf Al-Qari',
                      text: mdToPlainText(msg.content) + SHARE_ATTRIBUTION,
                      url: APP_URL,
                    }).catch(() => {});
                  }}
                  className="min-h-[48px] px-4 flex items-center justify-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors"
                  title="Share"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5"><path d="M13 4.5a2.5 2.5 0 11.702 1.737L6.97 9.604a2.518 2.518 0 010 .799l6.733 3.365a2.5 2.5 0 11-.671 1.341l-6.733-3.366a2.5 2.5 0 110-3.482l6.733-3.366A2.52 2.52 0 0113 4.5z" /></svg>
                  <span className="text-sm font-semibold">Share</span>
                </button>
              )}
            </div>
          )}
          </div>
        ))}
        {loading && (
          <div className="mr-auto bg-gray-100 dark:bg-stone-700 rounded-lg px-3 py-2">
            <div className="flex gap-1">
              <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
              <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
              <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
            </div>
          </div>
        )}
        {isTyping && typingText && (
          <div
            className="max-w-[85%] rounded-lg px-3 py-2 text-sm leading-relaxed mr-auto bg-gray-100 dark:bg-stone-700 text-gray-800 dark:text-gray-200"
          >
            <div className="ai-response prose dark:prose-invert max-w-none">
              <Suspense fallback={<span>{typingText}</span>}><Markdown components={mdComponents}>{typingText}</Markdown></Suspense>
            </div>
          </div>
        )}
        {followUps.length > 0 && !loading && !isTyping && (
          <div className="space-y-1.5 pt-2">
            {followUps.map((prompt) => (
              <button
                key={prompt}
                onClick={() => { sendMessage(prompt); }}
                className="w-full min-h-[44px] text-left px-3 py-2 text-sm text-gray-600 dark:text-gray-300 bg-gray-50 dark:bg-stone-700/50 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-900/20 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors border border-gray-200 dark:border-stone-600"
              >
                {prompt}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Input area */}
      <div className="shrink-0 border-t border-gray-200 dark:border-stone-600 p-3">
        <div className="flex gap-2">
          <textarea
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={verseKey ? `Ask about verse ${verseKey}...` : surahName ? `Ask about Surah ${surahName}...` : "Ask about the Quran..."}
            rows={1}
            className="flex-1 min-h-[44px] resize-none rounded-lg border border-gray-300 dark:border-stone-600 bg-white dark:bg-stone-700 px-3 py-2 text-sm text-gray-800 dark:text-gray-200 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-emerald-500"
          />
          <button
            onClick={() => sendMessage()}
            disabled={!input.trim() || loading || dailyLimitReached}
            className="shrink-0 min-h-[44px] px-3 py-2 bg-emerald-600 text-white text-sm font-medium rounded-lg disabled:opacity-40 hover:bg-emerald-700 transition-colors"
          >
            {dailyLimitReached ? 'Limit reached' : 'Send'}
          </button>
        </div>
        <p className="text-xs text-gray-400 dark:text-gray-500 mt-1.5 px-0.5 leading-relaxed">
          AI responses are generated by a machine learning model and may be inaccurate. Always verify with qualified scholars.{' '}
          <a
            href="https://quran.alqari.no/privacy.html"
            target="_blank"
            rel="noopener"
            className="underline hover:text-emerald-600 dark:hover:text-emerald-400"
            onClick={(e) => {
              if (Capacitor.isNativePlatform()) {
                e.preventDefault();
                window.open('https://quran.alqari.no/privacy.html', '_system');
              }
            }}
          >Privacy Policy</a>
        </p>
      </div>
    </div>
  );
}

function AiFontControls({ fontScale, onChange }: { fontScale: number; onChange: (scale: number) => void }) {
  return (
    <div className="flex items-center gap-1 shrink-0" aria-label="AI text size">
      <button
        type="button"
        onClick={() => onChange(Math.max(0.9, +(fontScale - 0.1).toFixed(1)))}
        disabled={fontScale <= 0.9}
        className="min-w-[44px] min-h-[44px] rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white/80 dark:bg-stone-800 text-sm font-bold text-gray-600 dark:text-gray-200 disabled:opacity-30"
        aria-label="Decrease AI font size"
      >
        A−
      </button>
      <button
        type="button"
        onClick={() => onChange(Math.min(1.7, +(fontScale + 0.1).toFixed(1)))}
        disabled={fontScale >= 1.7}
        className="min-w-[44px] min-h-[44px] rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white/80 dark:bg-stone-800 text-sm font-bold text-gray-600 dark:text-gray-200 disabled:opacity-30"
        aria-label="Increase AI font size"
      >
        A+
      </button>
    </div>
  );
}
