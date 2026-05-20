import { useState, useCallback, useRef, useEffect, lazy, Suspense } from 'react';
import { AI_TIER_INFO } from '../hooks/useSettings';
import type { AiTier } from '../hooks/useSettings';
import { getCachedResponse, setCachedResponse } from '../utils/aiCache';

const Markdown = lazy(() => import('react-markdown'));

const mdComponents = {
  a: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-emerald-600 dark:text-emerald-400 underline" {...props}>{children}</a>
  ),
};

const AI_FUNCTION_URL = import.meta.env.VITE_AI_FUNCTION_URL || 'https://quran-ai-func.azurewebsites.net/api/ask';

const SHARE_FOOTER = '\n\n— Shared via Mushaf Al-Qari\nhttps://quran.alqari.no';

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
  tier?: string;
  onTierChange?: (tier: AiTier) => void;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  tier?: string;
}

export function AiChat({ verseKey, verseText, translation, surahName, tier = 'quick', onTierChange }: AiChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [followUps, setFollowUps] = useState<string[]>([]);
  const [typingText, setTypingText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [actualTier, setActualTier] = useState<string | null>(null);
  const [remainingScholar, setRemainingScholar] = useState<number | null>(null);
  const [tierDropdownOpen, setTierDropdownOpen] = useState(false);
  const fullTextRef = useRef('');
  const tierRef = useRef(tier);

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
    if (tierRef.current !== tier) {
      setMessages([]);
      setFollowUps([]);
      setInput('');
      setTypingText('');
      setIsTyping(false);
      setActualTier(null);
      setRemainingScholar(null);
    }
    tierRef.current = tier;
  }, [tier]);

  // Typing animation effect
  useEffect(() => {
    if (!isTyping) return;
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
    if (!question || loading) return;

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

      const res = await fetch(AI_FUNCTION_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question,
          verseKey,
          verseText,
          translation,
          tier: tierRef.current,
          history: messages.map(m => ({ role: m.role, content: m.content })),
        }),
      });

      if (!res.ok) {
        if (res.status === 429) {
          const errData = await res.json().catch(() => null);
          throw new Error(errData?.error || 'You have reached the question limit. Please wait a minute before asking more.');
        }
        throw new Error('Failed to get response');
      }

      const data = await res.json();
      // Cache the response
      setCachedResponse(question, verseKey, tierRef.current, data.answer, data.followUps, data.actualTier);
      // Track tier info from response
      if (data.actualTier) setActualTier(data.actualTier);
      if (data.remainingScholar != null) setRemainingScholar(data.remainingScholar);
      // Start typing animation instead of adding message immediately
      fullTextRef.current = data.answer;
      setTypingText('');
      setIsTyping(true);
      if (data.followUps && data.followUps.length > 0) {
        setFollowUps(data.followUps);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Sorry, I was unable to process your question. Please try again.';
      setMessages(prev => [...prev, { role: 'assistant', content: message }]);
    } finally {
      setLoading(false);
    }
  }, [input, loading, verseKey, verseText, translation]);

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

  const tierInfo = AI_TIER_INFO[tier as AiTier] ?? AI_TIER_INFO.quick;

  return (
    <div className="flex flex-col h-full">
      {/* Tier & context indicator */}
      <div className="px-3 py-1.5 border-b border-gray-200 dark:border-stone-600 bg-gray-50 dark:bg-stone-800/50 flex items-center justify-between gap-2 relative">
        <div className="relative">
          <button
            onClick={() => setTierDropdownOpen(!tierDropdownOpen)}
            className="text-xs font-medium px-2.5 py-1 rounded-md bg-white dark:bg-stone-600 text-gray-800 dark:text-gray-100 shadow-sm hover:shadow-md hover:ring-1 hover:ring-emerald-400/50 transition-all flex items-center gap-1"
            title="Change AI mode"
          >
            <span>{tierInfo.label}</span>
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor" className="w-3 h-3 opacity-60"><path fillRule="evenodd" d="M4.22 6.22a.75.75 0 0 1 1.06 0L8 8.94l2.72-2.72a.75.75 0 1 1 1.06 1.06l-3.25 3.25a.75.75 0 0 1-1.06 0L4.22 7.28a.75.75 0 0 1 0-1.06Z" clipRule="evenodd" /></svg>
            {actualTier && actualTier !== tier && (
              <span className="text-amber-600 dark:text-amber-400 text-[10px]">(downgraded)</span>
            )}
          </button>
          {tierDropdownOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setTierDropdownOpen(false)} />
              <div className="absolute left-0 top-full mt-1 z-50 bg-white dark:bg-stone-700 rounded-lg shadow-lg border border-gray-200 dark:border-stone-600 py-1 min-w-[160px]">
                {(Object.keys(AI_TIER_INFO) as AiTier[]).map(t => {
                  const info = AI_TIER_INFO[t];
                  const selected = tier === t;
                  const limit = t === 'quick'
                    ? 'Unlimited'
                    : remainingScholar != null
                      ? `${remainingScholar} left today`
                      : '10/day';
                  return (
                    <button
                      key={t}
                      onClick={() => { onTierChange?.(t); setTierDropdownOpen(false); }}
                      className={[
                        'w-full text-left px-3 py-2 text-xs transition-colors',
                        selected
                          ? 'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 font-medium'
                          : 'text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-stone-600',
                      ].join(' ')}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium">{info.label}</span>
                        <span className="text-[10px] text-gray-400 dark:text-gray-500">{limit}</span>
                      </div>
                      <div className="text-[10px] text-gray-400 dark:text-gray-500 mt-0.5">{info.description}</div>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
        {remainingScholar != null && (tier === 'scholar' || tier === 'research') && (
          <span className="text-[10px] text-gray-400 dark:text-gray-500">
            {remainingScholar} {remainingScholar === 1 ? 'response' : 'responses'} left today
          </span>
        )}
      </div>
      {/* Context indicator */}
      {verseKey ? (
        <div className="px-3 py-2 border-b border-gray-200 dark:border-stone-600 bg-emerald-50 dark:bg-emerald-900/20">
          <p className="text-sm text-emerald-700 dark:text-emerald-400 font-medium">
            Context: Verse {verseKey}
          </p>
        </div>
      ) : surahName ? (
        <div className="px-3 py-2 border-b border-gray-200 dark:border-stone-600 bg-emerald-50 dark:bg-emerald-900/20">
          <p className="text-sm text-emerald-700 dark:text-emerald-400 font-medium">
            Context: Surah {surahName}
          </p>
        </div>
      ) : null}

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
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
                  className="w-full text-left px-3 py-2 text-sm text-gray-600 dark:text-gray-300 bg-gray-50 dark:bg-stone-700/50 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-900/20 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors border border-gray-200 dark:border-stone-600"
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
          <div className="prose prose-sm dark:prose-invert max-w-none"><Suspense fallback={<span>{msg.content}</span>}><Markdown components={mdComponents}>{msg.content}</Markdown></Suspense></div>
          {msg.role === 'assistant' && (
            <div className="flex gap-1 mt-2 border-t border-gray-200/50 dark:border-stone-600/50 pt-1.5">
              <button
                onClick={() => { navigator.clipboard.writeText(mdToPlainText(msg.content) + SHARE_FOOTER); }}
                className="p-1.5 rounded-md text-gray-500 dark:text-gray-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-gray-200 dark:hover:bg-stone-600 transition-colors"
                title="Copy"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4"><path d="M7 3.5A1.5 1.5 0 018.5 2h3.879a1.5 1.5 0 011.06.44l3.122 3.12A1.5 1.5 0 0117 6.622V12.5a1.5 1.5 0 01-1.5 1.5h-1v-3.379a3 3 0 00-.879-2.121L10.5 5.379A3 3 0 008.379 4.5H7v-1z" /><path d="M4.5 6A1.5 1.5 0 003 7.5v9A1.5 1.5 0 004.5 18h7a1.5 1.5 0 001.5-1.5v-5.879a1.5 1.5 0 00-.44-1.06L9.44 6.439A1.5 1.5 0 008.378 6H4.5z" /></svg>
              </button>
              {typeof navigator.share === 'function' && (
                <button
                  onClick={() => { navigator.share({ text: mdToPlainText(msg.content) + SHARE_FOOTER }).catch(() => {}); }}
                  className="p-1.5 rounded-md text-gray-500 dark:text-gray-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-gray-200 dark:hover:bg-stone-600 transition-colors"
                  title="Share"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4"><path d="M13 4.5a2.5 2.5 0 11.702 1.737L6.97 9.604a2.518 2.518 0 010 .799l6.733 3.365a2.5 2.5 0 11-.671 1.341l-6.733-3.366a2.5 2.5 0 110-3.482l6.733-3.366A2.52 2.52 0 0113 4.5z" /></svg>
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
            <div className="prose prose-sm dark:prose-invert max-w-none"><Suspense fallback={<span>{typingText}</span>}><Markdown components={mdComponents}>{typingText}</Markdown></Suspense></div>
          </div>
        )}
        {followUps.length > 0 && !loading && !isTyping && (
          <div className="space-y-1.5 pt-2">
            {followUps.map((prompt) => (
              <button
                key={prompt}
                onClick={() => { sendMessage(prompt); }}
                className="w-full text-left px-3 py-2 text-sm text-gray-600 dark:text-gray-300 bg-gray-50 dark:bg-stone-700/50 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-900/20 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors border border-gray-200 dark:border-stone-600"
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
            className="flex-1 resize-none rounded-lg border border-gray-300 dark:border-stone-600 bg-white dark:bg-stone-700 px-3 py-2 text-sm text-gray-800 dark:text-gray-200 placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-emerald-500"
          />
          <button
            onClick={() => sendMessage()}
            disabled={!input.trim() || loading}
            className="shrink-0 px-3 py-2 bg-emerald-600 text-white text-sm font-medium rounded-lg disabled:opacity-40 hover:bg-emerald-700 transition-colors"
          >
            Send
          </button>
        </div>
        <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-1.5 px-0.5 leading-relaxed">
          AI responses are generated by a machine learning model and may be inaccurate. Always verify with qualified scholars.{' '}
          <a href="/privacy.html" target="_blank" rel="noopener" className="underline hover:text-emerald-600 dark:hover:text-emerald-400">Privacy Policy</a>
        </p>
      </div>
    </div>
  );
}
