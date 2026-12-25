import type { CadenceCard } from '../types/content';

export type ClozeStatus = 'exact' | 'near_miss' | 'wrong';

export interface ClozeResult {
  status: ClozeStatus;
  isCorrect: boolean;
  isNearMiss: boolean;
  matchedAnswer: string | null;
  normalizedInput: string;
  expectedCanonical: string;
  feedbackHintEs?: string;
}

export type DiffTokenStatus = 'correct' | 'missing' | 'extra' | 'substituted';

export interface DiffToken {
  text: string;
  status: DiffTokenStatus;
  expected?: string;
}

export interface DictationResult {
  status: ClozeStatus;
  isExactMatch: boolean;
  isNearMiss: boolean;
  accuracy: number;
  tokens: DiffToken[];
  missingWords: string[];
  extraWords: string[];
  suggestedRating: 1 | 2 | 3 | 4;
}

const CONTRACTION_EXPANSIONS: Record<string, string[]> = {
  "i'm": ['i', 'am'],
  im: ['i', 'am'],
  "you're": ['you', 'are'],
  youre: ['you', 'are'],
  "we're": ['we', 'are'],
  "they're": ['they', 'are'],
  theyre: ['they', 'are'],
  "he's": ['he', 'is'],
  "she's": ['she', 'is'],
  "it's": ['it', 'is'],
  "that's": ['that', 'is'],
  thats: ['that', 'is'],
  "there's": ['there', 'is'],
  theres: ['there', 'is'],
  "what's": ['what', 'is'],
  whats: ['what', 'is'],
  "who's": ['who', 'is'],
  "here's": ['here', 'is'],
  "let's": ['let', 'us'],
  "i've": ['i', 'have'],
  ive: ['i', 'have'],
  "you've": ['you', 'have'],
  youve: ['you', 'have'],
  "we've": ['we', 'have'],
  weve: ['we', 'have'],
  "they've": ['they', 'have'],
  theyve: ['they', 'have'],
  "would've": ['would', 'have'],
  wouldve: ['would', 'have'],
  "should've": ['should', 'have'],
  shouldve: ['should', 'have'],
  "could've": ['could', 'have'],
  couldve: ['could', 'have'],
  "might've": ['might', 'have'],
  mightve: ['might', 'have'],
  "must've": ['must', 'have'],
  mustve: ['must', 'have'],
  "i'll": ['i', 'will'],
  "you'll": ['you', 'will'],
  "we'll": ['we', 'will'],
  "they'll": ['they', 'will'],
  "he'll": ['he', 'will'],
  "she'll": ['she', 'will'],
  "it'll": ['it', 'will'],
  "that'll": ['that', 'will'],
  "i'd": ['i', 'would'],
  "you'd": ['you', 'would'],
  "we'd": ['we', 'would'],
  "they'd": ['they', 'would'],
  "he'd": ['he', 'would'],
  "she'd": ['she', 'would'],
  "don't": ['do', 'not'],
  dont: ['do', 'not'],
  "doesn't": ['does', 'not'],
  doesnt: ['does', 'not'],
  "didn't": ['did', 'not'],
  didnt: ['did', 'not'],
  "won't": ['will', 'not'],
  wont: ['will', 'not'],
  "wouldn't": ['would', 'not'],
  wouldnt: ['would', 'not'],
  "shouldn't": ['should', 'not'],
  shouldnt: ['should', 'not'],
  "couldn't": ['could', 'not'],
  couldnt: ['could', 'not'],
  "can't": ['can', 'not'],
  cant: ['can', 'not'],
  cannot: ['can', 'not'],
  "isn't": ['is', 'not'],
  isnt: ['is', 'not'],
  "aren't": ['are', 'not'],
  arent: ['are', 'not'],
  "wasn't": ['was', 'not'],
  wasnt: ['was', 'not'],
  "weren't": ['were', 'not'],
  werent: ['were', 'not'],
  "haven't": ['have', 'not'],
  havent: ['have', 'not'],
  "hasn't": ['has', 'not'],
  hasnt: ['has', 'not'],
  "hadn't": ['had', 'not'],
  hadnt: ['had', 'not'],
  gonna: ['going', 'to'],
  wanna: ['want', 'to'],
  gotta: ['got', 'to'],
  kinda: ['kind', 'of'],
  sorta: ['sort', 'of'],
  outta: ['out', 'of'],
  lemme: ['let', 'me'],
  gimme: ['give', 'me'],
};

// Context-sensitive contractions ONLY when unambiguously followed by a past participle or "better"
// (Notice: "just" and "never" are intentionally excluded so "I'd just..." = "I would just" and "it's just..." = "it is just")
const HAD_FOLLOWERS = new Set([
  'had',
  'been',
  'done',
  'gone',
  'seen',
  'made',
  'taken',
  'used',
  'caught',
  'already',
  'better',
]);

const HAS_FOLLOWERS = new Set(['been', 'got', 'gotten', 'already']);

const SPELLING_EQUIVALENTS: Record<string, string> = {
  realise: 'realize',
  realised: 'realized',
  organise: 'organize',
  organises: 'organizes',
  organised: 'organized',
  colour: 'color',
  favourite: 'favorite',
  behaviour: 'behavior',
  neighbour: 'neighbor',
  neighbours: 'neighbors',
  neighbourhood: 'neighborhood',
  cancelled: 'canceled',
  ok: 'okay',
  till: 'until',
  '0': 'zero',
  '1': 'one',
  '2': 'two',
  '3': 'three',
  '4': 'four',
  '5': 'five',
  '6': 'six',
  '7': 'seven',
  '8': 'eight',
  '9': 'nine',
  '10': 'ten',
  '11': 'eleven',
  '12': 'twelve',
  '13': 'thirteen',
  '14': 'fourteen',
  '15': 'fifteen',
  '16': 'sixteen',
  '17': 'seventeen',
  '18': 'eighteen',
  '19': 'nineteen',
  '20': 'twenty',
  '30': 'thirty',
  '40': 'forty',
  '50': 'fifty',
  '60': 'sixty',
  '90': 'ninety',
};

// Common phonetic/homophone confusions that deserve Amber "near_miss" coaching (NOT red failure)
const PHONETIC_NEAR_MISS_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['would of', 'would have'],
  ['should of', 'should have'],
  ['could of', 'could have'],
  ['must of', 'must have'],
  ['here back', 'hear back'],
  ['here', 'hear'],
  ['right', 'write'],
  ['brake', 'break'],
  ['peace', 'piece'],
  ['our', 'hour'],
  ['no', 'know'],
  ['wait', 'weight'],
  ['meet', 'meat'],
  ['there', 'their'],
  ['its', 'it is'],
  ['your', 'you are'],
  ['use to', 'used to'],
  ['suppose to', 'supposed to'],
];

/**
 * Character-level Levenshtein distance for gentle near-miss typo detection.
 */
export function charLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  let curr = new Array<number>(n + 1).fill(0);

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j]! + 1, curr[j - 1]! + 1, prev[j - 1]! + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[n]!;
}

/**
 * Normalize raw text into lowercase clean words, handling punctuation, `% -> percent`,
 * smart apostrophes, hyphens, US/UK spelling equivalents, numbers, and spoken/mobile contractions.
 */
export function normalizeToCanonicalWords(raw: string): string[] {
  const cleaned = raw
    .toLowerCase()
    .replace(/%/g, ' percent ')
    .replace(/[\u2018\u2019\u2032`]/g, "'")
    .replace(/[\u201C\u201D"]/g, ' ')
    .replace(/[-–—/]/g, ' ')
    .replace(/[^a-z0-9'\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return [];

  const rawWords = cleaned
    .split(' ')
    .map((w) => w.replace(/^'+|'+$/g, ''))
    .filter(Boolean);

  const expanded: string[] = [];

  for (let i = 0; i < rawWords.length; i++) {
    const word = rawWords[i]!;
    const next = rawWords[i + 1] ?? '';

    if (
      (word === "i'd" ||
        word === "you'd" ||
        word === "we'd" ||
        word === "they'd" ||
        word === "he'd" ||
        word === "she'd") &&
      HAD_FOLLOWERS.has(next)
    ) {
      expanded.push(word.slice(0, -2), 'had');
      continue;
    }

    if (
      (word === "it's" || word === "he's" || word === "she's" || word === "that's") &&
      HAS_FOLLOWERS.has(next)
    ) {
      expanded.push(word.slice(0, -2), 'has');
      continue;
    }

    const expansion = CONTRACTION_EXPANSIONS[word];
    if (expansion) {
      for (const piece of expansion) {
        expanded.push(SPELLING_EQUIVALENTS[piece] ?? piece);
      }
      continue;
    }

    const normalizedWord = word.replace(/'$/g, '');
    expanded.push(SPELLING_EQUIVALENTS[normalizedWord] ?? normalizedWord);
  }

  return expanded;
}

export function normalizeCanonicalString(raw: string): string {
  return normalizeToCanonicalWords(raw).join(' ');
}

function isPhoneticNearMiss(inputNorm: string, expectedNorm: string): boolean {
  for (const [a, b] of PHONETIC_NEAR_MISS_PAIRS) {
    if ((inputNorm === a && expectedNorm === b) || (inputNorm === b && expectedNorm === a)) {
      return true;
    }
  }
  return false;
}

export interface EvaluateClozeOptions {
  /** Explicit card distractors that must ALWAYS evaluate as 'wrong' (never Amber 'near_miss'). */
  distractors?: readonly string[];
  /** Disable Amber near-miss matching (e.g. when selecting from multiple-choice buttons). */
  allowNearMiss?: boolean;
}

// Explicit Spanish->English grammatical traps that should NEVER be forgiven as a 1-letter typo
const GRAMMATICAL_TRAP_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['depends of', 'depends on'],
  ['depend of', 'depend on'],
  ['in', 'on'],
  ['of', 'on'],
  ['on', 'in'],
  ['at', 'in'],
  ['for', 'since'],
  ['since', 'for'],
  ['is', 'are'],
  ['are', 'is'],
  ['do', 'does'],
  ['does', 'do'],
  ['did', 'do'],
  ['made', 'did'],
  ['make', 'do'],
  ['lend', 'borrow'],
  ['borrow', 'lend'],
  ['has', 'is'],
  ['have', 'am'],
];

// Modals, auxiliaries, irregular verbs, quantifiers, determiners & prepositions where a 1-letter
// difference represents a genuine grammatical/lexical mistake rather than a spelling typo.
const GRAMMATICAL_CLOSED_CLASS_WORDS = new Set([
  'could',
  'would',
  'should',
  'will',
  'well',
  'shall',
  'must',
  'might',
  'have',
  'been',
  'were',
  'where',
  'does',
  'done',
  'make',
  'made',
  'take',
  'took',
  'give',
  'gave',
  'come',
  'came',
  'know',
  'knew',
  'grow',
  'grew',
  'fall',
  'fell',
  'hold',
  'held',
  'draw',
  'drew',
  'begin',
  'began',
  'begun',
  'drink',
  'drank',
  'drunk',
  'swim',
  'swam',
  'swum',
  'sing',
  'sang',
  'sung',
  'ring',
  'rang',
  'rung',
  'speak',
  'spoke',
  'write',
  'wrote',
  'drive',
  'drove',
  'ride',
  'rode',
  'rise',
  'rose',
  'wake',
  'woke',
  'wear',
  'wore',
  'bear',
  'bore',
  'tear',
  'tore',
  'this',
  'that',
  'these',
  'those',
  'then',
  'than',
  'into',
  'onto',
  'from',
  'over',
  'under',
  'with',
  'since',
  'until',
  'much',
  'many',
  'more',
  'most',
  'some',
  'same',
  'lend',
  'send',
  'live',
  'life',
  'leave',
  'left',
  'lose',
  'lost',
  'miss',
  'mess',
  'want',
  'went',
  'work',
  'word',
  'week',
  'weak',
]);

function isGrammaticalWordSwap(wIn: string, wExp: string): boolean {
  if (wIn === wExp) return false;
  // Short 1-3 letter words (in/on/of/at/to/for/has/had/ran/run/did/do/got/get/is/are)
  if (wIn.length <= 3 || wExp.length <= 3) return true;
  // Trailing inflectional -s / -d / -n (plural/uncountable, 3rd-person, past/participle)
  if (
    wIn === `${wExp}s` ||
    wExp === `${wIn}s` ||
    wIn === `${wExp}d` ||
    wExp === `${wIn}d` ||
    wIn === `${wExp}n` ||
    wExp === `${wIn}n`
  ) {
    return true;
  }
  // Both words belong to modals / auxiliaries / irregular verbs / determiners / prepositions
  if (GRAMMATICAL_CLOSED_CLASS_WORDS.has(wIn) && GRAMMATICAL_CLOSED_CLASS_WORDS.has(wExp)) {
    return true;
  }
  return false;
}

function isGrammaticalTrapMismatch(inputNorm: string, expectedNorm: string): boolean {
  for (const [a, b] of GRAMMATICAL_TRAP_PAIRS) {
    if (inputNorm === a && expectedNorm === b) return true;
  }

  const inWords = inputNorm.split(' ');
  const expWords = expectedNorm.split(' ');

  if (inWords.length === expWords.length) {
    const diffs: Array<[string, string]> = [];
    for (let i = 0; i < inWords.length; i++) {
      if (inWords[i] !== expWords[i]) {
        diffs.push([inWords[i]!, expWords[i]!]);
      }
    }
    if (diffs.length === 1 && isGrammaticalWordSwap(diffs[0]![0], diffs[0]![1])) {
      return true;
    }
  } else if (inWords.join('') !== expWords.join('')) {
    // Word count changed without merely omitting/inserting a space between identical letters
    return true;
  }

  return false;
}

/**
 * Evaluate a Smart Cloze response with 3-state feedback:
 * - 'exact' (Green): matches accepted_answers cleanly
 * - 'near_miss' (Amber): Levenshtein <= 1 spelling typo (len >= 5) or known English homophone
 *   when NOT an explicit distractor, NOT a grammatical/preposition/plural/modal error, and allowNearMiss !== false
 * - 'wrong' (Rose): genuine error, explicit distractor, or ES->EN grammatical calque
 */
export function evaluateCloze(
  userInput: string,
  acceptedAnswers: readonly string[],
  options: EvaluateClozeOptions = {},
): ClozeResult {
  const { distractors = [], allowNearMiss = true } = options;
  const normalizedInput = normalizeCanonicalString(userInput);
  const firstExpected = acceptedAnswers[0] ?? '';
  const expectedCanonical = normalizeCanonicalString(firstExpected);

  if (!normalizedInput) {
    return {
      status: 'wrong',
      isCorrect: false,
      isNearMiss: false,
      matchedAnswer: null,
      normalizedInput,
      expectedCanonical,
    };
  }

  for (const answer of acceptedAnswers) {
    if (normalizeCanonicalString(answer) === normalizedInput) {
      return {
        status: 'exact',
        isCorrect: true,
        isNearMiss: false,
        matchedAnswer: answer,
        normalizedInput,
        expectedCanonical,
      };
    }
  }

  if (!allowNearMiss) {
    return {
      status: 'wrong',
      isCorrect: false,
      isNearMiss: false,
      matchedAnswer: null,
      normalizedInput,
      expectedCanonical,
    };
  }

  // Never grant Amber near-miss if input matches an explicit distractor on the card
  const distractorSet = new Set(
    distractors.map((d) => normalizeCanonicalString(d)).filter(Boolean),
  );
  if (distractorSet.has(normalizedInput)) {
    return {
      status: 'wrong',
      isCorrect: false,
      isNearMiss: false,
      matchedAnswer: null,
      normalizedInput,
      expectedCanonical,
    };
  }

  for (const answer of acceptedAnswers) {
    const canon = normalizeCanonicalString(answer);

    if (isPhoneticNearMiss(normalizedInput, canon)) {
      return {
        status: 'near_miss',
        isCorrect: false,
        isNearMiss: true,
        matchedAnswer: answer,
        normalizedInput,
        expectedCanonical: canon,
        feedbackHintEs: '¡Casi! Lo escuchaste bien, pero ojo con cómo se escribe en inglés.',
      };
    }

    if (isGrammaticalTrapMismatch(normalizedInput, canon)) continue;

    if (canon.length >= 5 && charLevenshtein(normalizedInput, canon) <= 1) {
      return {
        status: 'near_miss',
        isCorrect: false,
        isNearMiss: true,
        matchedAnswer: answer,
        normalizedInput,
        expectedCanonical: canon,
        feedbackHintEs: '¡Casi! Solo se te escapó una letra al escribirlo.',
      };
    }
  }

  return {
    status: 'wrong',
    isCorrect: false,
    isNearMiss: false,
    matchedAnswer: null,
    normalizedInput,
    expectedCanonical,
  };
}

/**
 * Compute optimal word-level diff between user dictation and target sentence,
 * fairly accepting contractions, punctuation/case differences, and flagging Amber near-misses.
 */
export function evaluateDictation(userInput: string, targetText: string): DictationResult {
  const expectedWords = normalizeToCanonicalWords(targetText);
  const actualWords = normalizeToCanonicalWords(userInput);

  if (expectedWords.length === 0) {
    const exact = actualWords.length === 0;
    return {
      status: exact ? 'exact' : 'wrong',
      isExactMatch: exact,
      isNearMiss: false,
      accuracy: exact ? 1 : 0,
      tokens: [],
      missingWords: [],
      extraWords: actualWords,
      suggestedRating: exact ? 3 : 1,
    };
  }

  const m = expectedWords.length;
  const n = actualWords.length;

  const dp: number[][] = Array.from({ length: m + 1 }, () => Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i]![0] = i;
  for (let j = 0; j <= n; j++) dp[0]![j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = expectedWords[i - 1] === actualWords[j - 1] ? 0 : 1;
      const del = dp[i - 1]![j]! + 1;
      const ins = dp[i]![j - 1]! + 1;
      const sub = dp[i - 1]![j - 1]! + cost;
      dp[i]![j] = Math.min(del, ins, sub);
    }
  }

  const reversed: DiffToken[] = [];
  let i = m;
  let j = n;
  let matchedCount = 0;

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && expectedWords[i - 1] === actualWords[j - 1]) {
      reversed.push({ text: actualWords[j - 1]!, status: 'correct' });
      matchedCount++;
      i--;
      j--;
    } else if (i > 0 && j > 0 && dp[i]![j] === dp[i - 1]![j - 1]! + 1) {
      reversed.push({
        text: actualWords[j - 1]!,
        status: 'substituted',
        expected: expectedWords[i - 1]!,
      });
      i--;
      j--;
    } else if (i > 0 && dp[i]![j] === dp[i - 1]![j]! + 1) {
      reversed.push({ text: expectedWords[i - 1]!, status: 'missing' });
      i--;
    } else {
      reversed.push({ text: actualWords[j - 1]!, status: 'extra' });
      j--;
    }
  }

  const tokens = reversed.reverse();
  const missingWords = tokens
    .filter((t) => t.status === 'missing' || t.status === 'substituted')
    .map((t) => (t.status === 'substituted' ? t.expected! : t.text));
  const extraWords = tokens.filter((t) => t.status === 'extra').map((t) => t.text);

  const editDistance = dp[m]![n]!;
  const isExactMatch = editDistance === 0;
  const accuracy = Math.max(
    0,
    Math.min(1, Number(((matchedCount - extraWords.length * 0.25) / m).toFixed(4))),
  );

  // Near-miss ONLY when no entire word was omitted/inserted:
  // - Require subs.length === 1 before applying charLevenshtein <= 1 (fixes [].every() === true bug!)
  // - Missing a full word must NEVER evaluate as isNearMiss: true
  const missingCount = tokens.filter((t) => t.status === 'missing').length;
  const subs = tokens.filter((t) => t.status === 'substituted');
  const isMinorWordSlip = (t: DiffToken) => {
    const exp = t.expected ?? '';
    if (isPhoneticNearMiss(t.text, exp)) return true;
    return !isGrammaticalWordSwap(t.text, exp) && charLevenshtein(t.text, exp) <= 1;
  };
  const singleMinorTypo = editDistance === 1 && subs.length === 1 && isMinorWordSlip(subs[0]!);
  const highAccuracyMinorSlips =
    missingCount === 0 &&
    extraWords.length === 0 &&
    subs.length > 0 &&
    accuracy >= 0.85 &&
    subs.every(isMinorWordSlip);

  const isNearMiss = !isExactMatch && (singleMinorTypo || highAccuracyMinorSlips);
  const status: ClozeStatus = isExactMatch ? 'exact' : isNearMiss ? 'near_miss' : 'wrong';

  let suggestedRating: 1 | 2 | 3 | 4 = 1;
  if (isExactMatch) {
    suggestedRating = 3;
  } else if (isNearMiss || accuracy >= 0.78) {
    suggestedRating = 2;
  } else {
    suggestedRating = 1;
  }

  return {
    status,
    isExactMatch,
    isNearMiss,
    accuracy: isExactMatch ? 1 : accuracy,
    tokens,
    missingWords,
    extraWords,
    suggestedRating,
  };
}

/**
 * Progressive Hint #1 helper: turns "hear back" -> "h___ b___".
 */
export function buildFirstLetterHint(answer: string): string {
  return answer
    .trim()
    .split(/\s+/)
    .map((word) => {
      if (word.length <= 1) return word;
      return `${word[0]}${'_'.repeat(Math.min(5, word.length - 1))}`;
    })
    .join(' ');
}

/**
 * Builds deterministic 3-4 option multiple choice list for Guided mode & Progressive Hint #3.
 */
export function buildChoiceOptions(
  card: Pick<CadenceCard, 'id' | 'cloze_answer' | 'accepted_answers' | 'distractors' | 'trap_category'>,
  fallbackPool: readonly Pick<CadenceCard, 'id' | 'cloze_answer' | 'trap_category'>[] = [],
): string[] {
  const acceptedNorm = new Set(card.accepted_answers.map((a) => normalizeCanonicalString(a)));
  const options: string[] = [card.cloze_answer];
  const seenNorm = new Set<string>([normalizeCanonicalString(card.cloze_answer)]);

  if (card.distractors) {
    for (const d of card.distractors) {
      const dn = normalizeCanonicalString(d);
      if (dn && !seenNorm.has(dn) && !acceptedNorm.has(dn)) {
        options.push(d);
        seenNorm.add(dn);
      }
      if (options.length >= 4) break;
    }
  }

  // Fallback: pull distinct distractors from sibling cards in the same trap_category
  if (options.length < 4 && fallbackPool.length > 0) {
    const sameCat = fallbackPool.filter(
      (other) => other.id !== card.id && other.trap_category === card.trap_category,
    );
    const others = sameCat.length >= 3 ? sameCat : fallbackPool.filter((o) => o.id !== card.id);
    for (const other of others) {
      const dn = normalizeCanonicalString(other.cloze_answer);
      if (dn && !seenNorm.has(dn) && !acceptedNorm.has(dn)) {
        options.push(other.cloze_answer);
        seenNorm.add(dn);
      }
      if (options.length >= 4) break;
    }
  }

  // Deterministic Fisher-Yates shuffle seeded by card.id so options don't jump on re-render
  let seed = 0;
  for (let i = 0; i < card.id.length; i++) {
    seed = (seed * 31 + card.id.charCodeAt(i)) >>> 0;
  }
  const shuffled = [...options];
  for (let i = shuffled.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const tmp = shuffled[i]!;
    shuffled[i] = shuffled[j]!;
    shuffled[j] = tmp;
  }
  return shuffled;
}
