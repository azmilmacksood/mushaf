/**
 * Text-based Tajweed rule detection engine.
 * Detects Tajweed rules from Uthmani Arabic text using character-sequence pattern matching.
 */

// ── Rule Types ─────────────────────────────────────────────────────────────────

export type TajweedRule =
  | 'ghunna'
  | 'idgham_ghunna'
  | 'idgham_no_ghunna'
  | 'iqlab'
  | 'ikhfa'
  | 'izhar'
  | 'ikhfa_shafawi'
  | 'idgham_shafawi'
  | 'qalqalah'
  | 'madd_tabii'
  | 'madd_muttasil'
  | 'madd_munfasil'
  | 'madd_lazim'
  | 'lam_shamsiyyah';

export interface TajweedAnnotation {
  startIndex: number;
  endIndex: number;     // exclusive
  rule: TajweedRule;
}

export interface TajweedRuleInfo {
  rule: TajweedRule;
  label: string;
  arabicLabel: string;
  color: string;
  description: string;
}

// ── Rule Metadata ──────────────────────────────────────────────────────────────

export const TAJWEED_RULES: Record<TajweedRule, TajweedRuleInfo> = {
  ghunna: {
    rule: 'ghunna',
    label: 'Ghunna',
    arabicLabel: 'غنة',
    color: '#FF7043',
    description: 'Nasalization on doubled Noon or Meem (mushaddad) — held for 2 beats',
  },
  idgham_ghunna: {
    rule: 'idgham_ghunna',
    label: 'Idgham with Ghunna',
    arabicLabel: 'إدغام بغنة',
    color: '#AB47BC',
    description: 'Noon Sakinah/Tanween merges into ي ن م و with nasalization',
  },
  idgham_no_ghunna: {
    rule: 'idgham_no_ghunna',
    label: 'Idgham without Ghunna',
    arabicLabel: 'إدغام بلا غنة',
    color: '#7E57C2',
    description: 'Noon Sakinah/Tanween merges into ل ر without nasalization',
  },
  iqlab: {
    rule: 'iqlab',
    label: 'Iqlab',
    arabicLabel: 'إقلاب',
    color: '#26A69A',
    description: 'Noon Sakinah/Tanween before ب converts to Meem sound with Ghunna',
  },
  ikhfa: {
    rule: 'ikhfa',
    label: 'Ikhfa',
    arabicLabel: 'إخفاء حقيقي',
    color: '#42A5F5',
    description: 'Noon Sakinah/Tanween is partially hidden before 15 specific letters',
  },
  izhar: {
    rule: 'izhar',
    label: 'Izhar',
    arabicLabel: 'إظهار حلقي',
    color: '#66BB6A',
    description: 'Noon Sakinah/Tanween is clearly pronounced before 6 throat letters',
  },
  ikhfa_shafawi: {
    rule: 'ikhfa_shafawi',
    label: 'Ikhfa Shafawi',
    arabicLabel: 'إخفاء شفوي',
    color: '#5C6BC0',
    description: 'Meem Sakinah is partially hidden before ب',
  },
  idgham_shafawi: {
    rule: 'idgham_shafawi',
    label: 'Idgham Shafawi',
    arabicLabel: 'إدغام شفوي',
    color: '#8D6E63',
    description: 'Meem Sakinah merges into following Meem',
  },
  qalqalah: {
    rule: 'qalqalah',
    label: 'Qalqalah',
    arabicLabel: 'قلقلة',
    color: '#EF5350',
    description: 'Echoing bounce on ق ط ب ج د when they have Sukun',
  },
  madd_tabii: {
    rule: 'madd_tabii',
    label: 'Madd Tabii',
    arabicLabel: 'مد طبيعي',
    color: '#FFA726',
    description: 'Natural prolongation of 2 beats on Alef, Waw, or Ya',
  },
  madd_muttasil: {
    rule: 'madd_muttasil',
    label: 'Madd Wajib Muttasil',
    arabicLabel: 'مد واجب متصل',
    color: '#EC407A',
    description: 'Obligatory prolongation of 4-5 beats when Hamza follows Madd letter in same word',
  },
  madd_munfasil: {
    rule: 'madd_munfasil',
    label: 'Madd Jaiz Munfasil',
    arabicLabel: 'مد جائز منفصل',
    color: '#AB47BC',
    description: 'Permissible prolongation of 2-5 beats when word ends with Madd letter and next word starts with Hamza',
  },
  madd_lazim: {
    rule: 'madd_lazim',
    label: 'Madd Lazim',
    arabicLabel: 'مد لازم',
    color: '#D32F2F',
    description: 'Obligatory prolongation of 6 beats when Sukun or Shadda follows Madd letter',
  },
  lam_shamsiyyah: {
    rule: 'lam_shamsiyyah',
    label: 'Lam Shamsiyyah',
    arabicLabel: 'لام شمسية',
    color: '#FFB300',
    description: 'Lam in ال assimilates into the following sun letter',
  },
};

// ── Character Sets ──────────────────────────────────────────────────────────────

const NOON = '\u0646';          // ن
const MEEM = '\u0645';          // م
const BA = '\u0628';            // ب
const SUKUN = '\u0652';         // ْ
const SHADDA = '\u0651';        // ّ
const HAMZA_CHARS = 'ءأإئؤ';

// Tanween characters
const TANWEEN = '\u064B\u064C\u064D'; // Fathatan, Dammatan, Kasratan

// Idgham bi-Ghunna letters: ي ن م و
const IDGHAM_GHUNNA_LETTERS = 'ينمو';
// Idgham bila-Ghunna letters: ل ر
const IDGHAM_NO_GHUNNA_LETTERS = 'لر';
// Izhar (throat) letters: ء ه ع ح غ خ
const IZHAR_LETTERS = 'ءهعحغخ';
// Ikhfa letters (15)
const IKHFA_LETTERS = 'تثجدذزسشصضطظفقك';
// Qalqalah letters: ق ط ب ج د
const QALQALAH_LETTERS = 'قطبجد';
// Madd letters: ا و ي
const MADD_ALEF = '\u0627';    // ا
const MADD_WAW = '\u0648';     // و
const MADD_YA = '\u064A';      // ي
const FATHA = '\u064E';
const DAMMA = '\u064F';
const KASRA = '\u0650';
// Sun letters (for Lam Shamsiyyah)
const SUN_LETTERS = 'تثدذرزسشصضطظلن';
const LAM = '\u0644';           // ل
const ALEF = '\u0627';          // ا

function isDiacritic(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (code >= 0x064B && code <= 0x065F) || code === 0x0670;
}

function isLetter(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (code >= 0x0621 && code <= 0x064A) || code === 0x0671;
}

/** Find the next Arabic letter after position i, skipping diacritics and spaces */
function nextLetter(text: string, i: number): { char: string; index: number } | null {
  for (let j = i + 1; j < text.length; j++) {
    if (isLetter(text[j])) return { char: text[j], index: j };
    if (!isDiacritic(text[j]) && text[j] !== ' ') return null;
  }
  return null;
}

/** Check if a character at position has Sukun after it */
function hasSukun(text: string, i: number): boolean {
  const next = i + 1;
  return next < text.length && text[next] === SUKUN;
}

/** Check if a character at position has Shadda after it */
function hasShadda(text: string, i: number): boolean {
  const next = i + 1;
  if (next < text.length && text[next] === SHADDA) return true;
  // Shadda may follow another diacritic
  if (next + 1 < text.length && isDiacritic(text[next]) && text[next + 1] === SHADDA) return true;
  return false;
}

/** Check if a character at position has a specific vowel after it */
function hasVowelAfter(text: string, i: number, vowel: string): boolean {
  for (let j = i + 1; j < text.length && isDiacritic(text[j]); j++) {
    if (text[j] === vowel) return true;
  }
  return false;
}

/** Check if Noon at position is Noon Sakinah (has Sukun or no vowel) */
function isNoonSakinah(text: string, i: number): boolean {
  if (text[i] !== NOON) return false;
  if (hasSukun(text, i)) return true;
  // If no diacritic follows at all (end of word), treat as sakinah
  const next = i + 1;
  if (next >= text.length || text[next] === ' ') return true;
  // If next char is a letter (no diacritic in between), it's likely sakinah
  if (isLetter(text[next])) return true;
  return false;
}

/** Check if character at position has Tanween */
function hasTanween(text: string, i: number): boolean {
  for (let j = i + 1; j < text.length && isDiacritic(text[j]); j++) {
    if (TANWEEN.includes(text[j])) return true;
  }
  // Also check the character itself
  if (TANWEEN.includes(text[i])) return true;
  return false;
}

/** Check if Meem at position is Meem Sakinah */
function isMeemSakinah(text: string, i: number): boolean {
  if (text[i] !== MEEM) return false;
  if (hasSukun(text, i)) return true;
  const next = i + 1;
  if (next >= text.length || text[next] === ' ') return true;
  if (isLetter(text[next])) return true;
  return false;
}

// ── Detection Engine ────────────────────────────────────────────────────────────

/** Detect all Tajweed rules in a verse's Uthmani text */
export function detectTajweedRules(text: string): TajweedAnnotation[] {
  const annotations: TajweedAnnotation[] = [];

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    // ── Ghunna (Mushaddad Noon or Meem) ──
    if ((ch === NOON || ch === MEEM) && hasShadda(text, i)) {
      annotations.push({ startIndex: i, endIndex: i + 1, rule: 'ghunna' });
      continue;
    }

    // ── Noon Sakinah / Tanween Rules ──
    const isNS = isNoonSakinah(text, i);
    const isTW = isLetter(ch) && hasTanween(text, i);

    if (isNS || isTW) {
      const next = nextLetter(text, i);
      if (next) {
        const nl = next.char;

        if (nl === BA) {
          // Iqlab: Noon Sakinah/Tanween + Ba
          annotations.push({ startIndex: i, endIndex: next.index + 1, rule: 'iqlab' });
          continue;
        }
        if (IDGHAM_GHUNNA_LETTERS.includes(nl) && !isNS) {
          // Idgham bi-Ghunna only applies across word boundaries for Tanween
          annotations.push({ startIndex: i, endIndex: next.index + 1, rule: 'idgham_ghunna' });
          continue;
        }
        if (IDGHAM_GHUNNA_LETTERS.includes(nl) && isNS) {
          // Check if it's across a word boundary (space between)
          let hasSpace = false;
          for (let k = i + 1; k < next.index; k++) {
            if (text[k] === ' ') { hasSpace = true; break; }
          }
          if (hasSpace) {
            annotations.push({ startIndex: i, endIndex: next.index + 1, rule: 'idgham_ghunna' });
            continue;
          }
          // Same word: it's Ghunna (e.g., doubled noon)
        }
        if (IDGHAM_NO_GHUNNA_LETTERS.includes(nl)) {
          annotations.push({ startIndex: i, endIndex: next.index + 1, rule: 'idgham_no_ghunna' });
          continue;
        }
        if (IZHAR_LETTERS.includes(nl)) {
          annotations.push({ startIndex: i, endIndex: i + 1, rule: 'izhar' });
          continue;
        }
        if (IKHFA_LETTERS.includes(nl)) {
          annotations.push({ startIndex: i, endIndex: next.index + 1, rule: 'ikhfa' });
          continue;
        }
      }
    }

    // ── Meem Sakinah Rules ──
    if (isMeemSakinah(text, i)) {
      const next = nextLetter(text, i);
      if (next) {
        if (next.char === BA) {
          annotations.push({ startIndex: i, endIndex: i + 1, rule: 'ikhfa_shafawi' });
          continue;
        }
        if (next.char === MEEM) {
          annotations.push({ startIndex: i, endIndex: next.index + 1, rule: 'idgham_shafawi' });
          continue;
        }
      }
    }

    // ── Qalqalah ──
    if (QALQALAH_LETTERS.includes(ch) && hasSukun(text, i)) {
      annotations.push({ startIndex: i, endIndex: i + 1, rule: 'qalqalah' });
      continue;
    }

    // ── Lam Shamsiyyah ──
    if (ch === LAM && i > 0) {
      // Check if this is ال (Alef-Lam)
      const prevIdx = i - 1;
      if (text[prevIdx] === ALEF || text[prevIdx] === '\u0671') {
        const next = nextLetter(text, i);
        if (next && SUN_LETTERS.includes(next.char)) {
          annotations.push({ startIndex: i, endIndex: i + 1, rule: 'lam_shamsiyyah' });
          continue;
        }
      }
    }

    // ── Madd Rules ──
    if (ch === MADD_ALEF || ch === MADD_WAW || ch === MADD_YA) {
      const isMaddLetter =
        (ch === MADD_ALEF && i > 0 && hasVowelAfter(text, i - 1, FATHA)) ||
        (ch === MADD_WAW && hasSukun(text, i) && i > 0 && hasVowelAfter(text, i - 1, DAMMA)) ||
        (ch === MADD_YA && hasSukun(text, i) && i > 0 && hasVowelAfter(text, i - 1, KASRA));

      // Simplified Alef check: Alef after a letter is usually a Madd letter
      const isSimpleMadd = ch === MADD_ALEF && i > 0 && isLetter(text[i - 1]);

      if (isMaddLetter || isSimpleMadd) {
        const next = nextLetter(text, i);
        if (next) {
          if (HAMZA_CHARS.includes(next.char)) {
            // Check if same word (no space between)
            let hasSpace = false;
            for (let k = i + 1; k < next.index; k++) {
              if (text[k] === ' ') { hasSpace = true; break; }
            }
            if (!hasSpace) {
              annotations.push({ startIndex: i, endIndex: next.index + 1, rule: 'madd_muttasil' });
              continue;
            } else {
              annotations.push({ startIndex: i, endIndex: i + 1, rule: 'madd_munfasil' });
              continue;
            }
          }
          if (hasSukun(text, next.index) || hasShadda(text, next.index)) {
            annotations.push({ startIndex: i, endIndex: next.index + 1, rule: 'madd_lazim' });
            continue;
          }
        }
        // Default: natural madd
        annotations.push({ startIndex: i, endIndex: i + 1, rule: 'madd_tabii' });
      }
    }
  }

  // Sort by position and remove overlaps (keep first detected)
  annotations.sort((a, b) => a.startIndex - b.startIndex);
  const result: TajweedAnnotation[] = [];
  let lastEnd = -1;
  for (const ann of annotations) {
    if (ann.startIndex >= lastEnd) {
      result.push(ann);
      lastEnd = ann.endIndex;
    }
  }

  return result;
}

/** Get all unique rules present in annotations */
export function getActiveRules(annotations: TajweedAnnotation[]): TajweedRule[] {
  return [...new Set(annotations.map(a => a.rule))];
}
