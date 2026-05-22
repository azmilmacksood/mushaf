/**
 * Test recitation matching accuracy by transcribing Sheikh Husary's audio
 * of Surah An-Naba through Azure Custom Speech and running the matching algorithm.
 *
 * Usage: node scripts/test-recitation-accuracy.mjs
 */

import * as sdk from 'microsoft-cognitiveservices-speech-sdk';
import { writeFileSync, unlinkSync, existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { execSync } from 'child_process';

const API_BASE = 'https://api.quran.com/api/v4';
const TOKEN_URL = 'https://orange-forest-06e91030f.7.azurestaticapps.net/api/speech-token';
const CUSTOM_ENDPOINT_ID = ''; // Disabled — base model outperforms custom endpoint
const FFMPEG = process.env.FFMPEG_PATH || 'C:\\Users\\mazmil\\AppData\\Local\\Microsoft\\WinGet\\Links\\ffmpeg.exe';
const RECITER_ID = parseInt(process.argv[2] || '6', 10); // Default: Sheikh Husary

// ─── Normalization (mirrors src/utils/arabicNormalization.ts) ────────────────

const TASHKEEL_REGEX = /[\u064B-\u065F\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06FC]/g;
const PRESENTATION_FORMS = [
  [/[\uFEFB\uFEFC]/g, 'لا'],
  [/[\uFEF7\uFEF8]/g, 'لا'],
  [/[\uFEF9\uFEFA]/g, 'لا'],
  [/[\uFEF5\uFEF6]/g, 'لا'],
];

function normalizeArabic(text) {
  let t = text.replace(/\u0671/g, '\u0627').replace(TASHKEEL_REGEX, '');
  t = t.normalize('NFKC');
  for (const [pattern, replacement] of PRESENTATION_FORMS) {
    t = t.replace(pattern, replacement);
  }
  t = t.replace(/[\u0640\u200B-\u200F\uFEFF\u200C\u200D]/g, '');
  t = t.replace(/\u0670/g, '\u0627');
  t = t.replace(/[إأآٱ]/g, 'ا');
  t = t.replace(/[ؤئء]/g, '');
  t = t.replace(/ى/g, 'ي');
  t = t.replace(/ة/g, 'ه');
  t = t.replace(/ا{2,}/g, 'ا');
  t = t.replace(/[^\u0621-\u064A\u0671-\u06D5\s]/g, '');
  t = t.replace(/\s+/g, ' ');
  return t.trim();
}

// ─── Levenshtein similarity ─────────────────────────────────────────────────

function levenshteinSimilarity(a, b) {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i-1] === b[j-1]
        ? dp[i-1][j-1]
        : 1 + Math.min(dp[i-1][j], dp[i][j-1], dp[i-1][j-1]);
    }
  }
  return 1 - dp[m][n] / Math.max(m, n);
}

// ─── Fetch helpers ──────────────────────────────────────────────────────────

async function fetchPageWords(page) {
  const url = `${API_BASE}/verses/by_page/${page}?language=ar&words=true&word_fields=text_uthmani&per_page=50`;
  const res = await fetch(url);
  const data = await res.json();
  const words = [];
  for (const verse of data.verses) {
    for (const word of verse.words) {
      if (word.char_type_name === 'word') {
        words.push({
          verseKey: verse.verse_key,
          text: word.text_uthmani,
          normalized: normalizeArabic(word.text_uthmani),
        });
      }
    }
  }
  return words;
}

async function fetchAudioUrl(verseKey) {
  const res = await fetch(`${API_BASE}/recitations/${RECITER_ID}/by_ayah/${verseKey}`);
  const data = await res.json();
  const file = data.audio_files?.[0];
  if (!file) return null;
  const url = file.url.startsWith('//') ? `https:${file.url}` : `https://verses.quran.com/${file.url}`;
  return url;
}

async function downloadAudio(url, outPath) {
  const res = await fetch(url);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(outPath, buf);
}

async function getSpeechToken() {
  const res = await fetch(TOKEN_URL);
  return res.json();
}

// ─── Transcribe with Azure ──────────────────────────────────────────────────

async function transcribeAudio(filePath, token, region, phraseHints = []) {
  // Convert MP3 to WAV (16kHz mono PCM — Azure STT preferred format)
  const wavPath = filePath.replace('.mp3', '.wav');
  execSync(`"${FFMPEG}" -y -i "${filePath}" -ar 16000 -ac 1 -f wav "${wavPath}"`, { stdio: 'ignore' });

  return new Promise((resolvePromise, reject) => {
    const speechConfig = sdk.SpeechConfig.fromAuthorizationToken(token, region);
    speechConfig.speechRecognitionLanguage = 'ar-SA';
    speechConfig.outputFormat = sdk.OutputFormat.Detailed;

    const audioConfig = sdk.AudioConfig.fromWavFileInput(readFileSync(wavPath));
    const recognizer = new sdk.SpeechRecognizer(speechConfig, audioConfig);

    // Add phrase hints to boost recognition
    if (phraseHints.length > 0) {
      const phraseList = sdk.PhraseListGrammar.fromRecognizer(recognizer);
      for (const phrase of phraseHints) {
        phraseList.addPhrase(phrase);
      }
    }

    const results = [];
    let done = false;

    recognizer.recognized = (_, e) => {
      if (e.result.reason === sdk.ResultReason.RecognizedSpeech) {
        results.push(e.result.text);
      }
    };

    recognizer.canceled = (_, e) => {
      if (done) return;
      done = true;
      if (e.reason === sdk.CancellationReason.Error) {
        reject(new Error(`${e.errorCode}: ${e.errorDetails}`));
      } else {
        recognizer.close();
        if (existsSync(wavPath)) unlinkSync(wavPath);
        resolvePromise(results);
      }
    };

    recognizer.sessionStopped = () => {
      if (done) return;
      done = true;
      recognizer.stopContinuousRecognitionAsync(() => {
        recognizer.close();
        if (existsSync(wavPath)) unlinkSync(wavPath);
        resolvePromise(results);
      });
    };

    recognizer.startContinuousRecognitionAsync(
      () => {},
      (err) => reject(new Error(err))
    );
  });
}

/**
 * Transcribe with Pronunciation Assessment — returns per-word accuracy scores.
 * referenceText is what we expect the speaker to say.
 */
async function transcribeWithPronAssessment(filePath, token, region, referenceText) {
  const wavPath = filePath.replace('.mp3', '.wav');
  execSync(`"${FFMPEG}" -y -i "${filePath}" -ar 16000 -ac 1 -f wav "${wavPath}"`, { stdio: 'ignore' });

  return new Promise((resolvePromise, reject) => {
    const speechConfig = sdk.SpeechConfig.fromAuthorizationToken(token, region);
    speechConfig.speechRecognitionLanguage = 'ar-SA';
    speechConfig.outputFormat = sdk.OutputFormat.Detailed;

    const audioConfig = sdk.AudioConfig.fromWavFileInput(readFileSync(wavPath));
    const recognizer = new sdk.SpeechRecognizer(speechConfig, audioConfig);

    // Configure Pronunciation Assessment
    const pronConfig = new sdk.PronunciationAssessmentConfig(
      referenceText,
      sdk.PronunciationAssessmentGradingSystem.HundredMark,
      sdk.PronunciationAssessmentGranularity.Word,
      true // enableMiscue
    );
    pronConfig.applyTo(recognizer);

    const allWords = [];
    let done = false;

    recognizer.recognized = (_, e) => {
      if (e.result.reason === sdk.ResultReason.RecognizedSpeech) {
        try {
          const json = e.result.properties.getProperty(sdk.PropertyId.SpeechServiceResponse_JsonResult);
          const parsed = JSON.parse(json);
          const words = parsed?.NBest?.[0]?.Words || [];
          allWords.push(...words);
        } catch {}
      }
    };

    recognizer.canceled = (_, e) => {
      if (done) return;
      done = true;
      if (e.reason === sdk.CancellationReason.Error) {
        reject(new Error(`${e.errorCode}: ${e.errorDetails}`));
      } else {
        recognizer.close();
        if (existsSync(wavPath)) unlinkSync(wavPath);
        resolvePromise(allWords);
      }
    };

    recognizer.sessionStopped = () => {
      if (done) return;
      done = true;
      recognizer.stopContinuousRecognitionAsync(() => {
        recognizer.close();
        if (existsSync(wavPath)) unlinkSync(wavPath);
        resolvePromise(allWords);
      });
    };

    recognizer.startContinuousRecognitionAsync(
      () => {},
      (err) => reject(new Error(err))
    );
  });
}

// ─── Matching logic ─────────────────────────────────────────────────────────

function matchWords(expectedWords, transcribedText) {
  const spokenWords = normalizeArabic(transcribedText).split(/\s+/).filter(w => w.length > 0);
  let cursor = 0;
  let matched = 0;

  for (let i = 0; i < spokenWords.length; i++) {
    if (cursor >= expectedWords.length) break;
    const spoken = spokenWords[i];
    const expected = expectedWords[cursor].normalized;
    const sim = levenshteinSimilarity(spoken, expected);
    const threshold = expected.length <= 2 ? 0.90
      : expected.length === 3 ? 0.65
      : expected.length >= 7 ? 0.50
      : 0.55;

    if (sim >= threshold) {
      matched++;
      cursor++;
    } else if (expected.length <= 2 && spoken.startsWith(expected)) {
      matched++;
      cursor++;
    } else if (expected.length >= 5 && sim >= Math.max(0.50, threshold - 0.10)) {
      matched++;
      cursor++;
    } else {
      // Recovery: try skipping 1-2 expected words (handles missed words)
      for (let skip = 1; skip <= 2 && cursor + skip < expectedWords.length; skip++) {
        const next = expectedWords[cursor + skip].normalized;
        const nextSim = levenshteinSimilarity(spoken, next);
        const nextThreshold = next.length <= 2 ? 0.90
          : next.length === 3 ? 0.65
          : next.length >= 7 ? 0.50
          : 0.55;
        if (nextSim >= nextThreshold || (next.length <= 2 && spoken.startsWith(next))) {
          cursor += skip; // skip missed words
          matched++;
          cursor++;
          break;
        }
      }
    }
  }

  return { matched, total: expectedWords.length, cursor };
}

// ─── Pronunciation Assessment Matching ───────────────────────────────────────

function matchWithPronAssessment(expectedWords, pronWords) {
  let matched = 0;
  let cursor = 0;

  for (const pw of pronWords) {
    if (cursor >= expectedWords.length) break;
    const errorType = pw.PronunciationAssessment?.ErrorType || 'None';
    const accuracy = pw.PronunciationAssessment?.AccuracyScore ?? 0;

    if (errorType === 'Insertion') continue; // extra word, skip
    if (errorType === 'Omission') {
      cursor++; // expected word was skipped
      continue;
    }
    // 'None' or 'Mispronunciation'
    if (accuracy >= 40) matched++;
    cursor++;
  }

  return { matched, total: expectedWords.length };
}

// ─── Main ───────────────────────────────────────────────────────────────────

const USE_PRON_ASSESSMENT = process.argv.includes('--pa');

async function main() {
  console.log(`=== Recitation Accuracy Test: Page 582 (Reciter ID: ${RECITER_ID}) ===`);
  console.log(`  Mode: ${USE_PRON_ASSESSMENT ? 'Pronunciation Assessment' : 'STT + Fuzzy Matching'}\n`);

  // 1. Fetch page words
  console.log('Fetching word data for page 582...');
  const words = await fetchPageWords(582);
  console.log(`  ${words.length} words on page\n`);

  // 2. Get speech token
  const { token, region } = await getSpeechToken();
  console.log(`Auth: region=${region}\n`);

  // 3. Get unique verse keys on this page
  const verseKeys = [...new Set(words.map(w => w.verseKey))];
  console.log(`Verses on page: ${verseKeys.join(', ')}\n`);

  let totalMatched = 0;
  let totalWords = 0;

  for (const verseKey of verseKeys) {
    const verseWords = words.filter(w => w.verseKey === verseKey);
    const audioUrl = await fetchAudioUrl(verseKey);
    if (!audioUrl) {
      console.log(`  ⚠ No audio for ${verseKey}`);
      continue;
    }

    // Download
    const tmpFile = resolve(`temp_${verseKey.replace(':', '_')}.mp3`);
    await downloadAudio(audioUrl, tmpFile);

    try {
      if (USE_PRON_ASSESSMENT) {
        // Pronunciation Assessment mode
        const referenceText = verseWords.map(w => w.normalized).join(' ');
        const pronWords = await transcribeWithPronAssessment(tmpFile, token, region, referenceText);
        const { matched, total } = matchWithPronAssessment(verseWords, pronWords);
        const pct = ((matched / total) * 100).toFixed(0);
        const icon = matched === total ? '✅' : matched >= total * 0.7 ? '🟡' : '❌';
        const wordDetails = pronWords
          .filter(w => (w.PronunciationAssessment?.ErrorType || 'None') !== 'Insertion')
          .map(w => `${w.Word}:${w.PronunciationAssessment?.AccuracyScore ?? 0}`)
          .join(' ');
        console.log(`  ${icon} ${verseKey}: ${matched}/${total} words (${pct}%) — ${wordDetails.slice(0, 80)}`);

        totalMatched += matched;
        totalWords += total;
      } else {
        // STT + fuzzy matching mode
        const phraseHints = [
          ...verseWords.map(w => w.text),
          verseWords.map(w => w.text).join(' '),
          ...verseWords.map(w => w.normalized),
        ];
        const results = await transcribeAudio(tmpFile, token, region, phraseHints);
        const transcription = results.join(' ');
        const { matched, total } = matchWords(verseWords, transcription);
        const pct = ((matched / total) * 100).toFixed(0);
        const icon = matched === total ? '✅' : matched >= total * 0.7 ? '🟡' : '❌';
        console.log(`  ${icon} ${verseKey}: ${matched}/${total} words (${pct}%) — "${transcription.slice(0, 60)}..."`);

        totalMatched += matched;
        totalWords += total;
      }
    } catch (err) {
      console.log(`  ❌ ${verseKey}: Error — ${err.message}`);
    } finally {
      if (existsSync(tmpFile)) unlinkSync(tmpFile);
    }

    // Rate limit
    await new Promise(r => setTimeout(r, 500));
  }

  console.log(`\n${'═'.repeat(60)}`);
  console.log(`  TOTAL: ${totalMatched}/${totalWords} words (${((totalMatched/totalWords)*100).toFixed(1)}%)`);
  console.log(`${'═'.repeat(60)}`);
}

main().catch(err => {
  console.error('Fatal:', err);
  process.exit(1);
});
