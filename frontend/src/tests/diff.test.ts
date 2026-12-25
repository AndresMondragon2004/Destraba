import { describe, expect, it } from 'vitest';
import {
  buildChoiceOptions,
  buildFirstLetterHint,
  evaluateCloze,
  evaluateDictation,
  normalizeCanonicalString,
  normalizeToCanonicalWords,
} from '../engine/diff';

describe('engine/diff — normalization, mobile contractions & numbers', () => {
  it('ignores case, extra spaces, smart quotes, hyphens, UK spelling and punctuation', () => {
    expect(normalizeCanonicalString("  I’ve   been—working,  on it!  ")).toBe('i have been working on it');
    expect(normalizeCanonicalString('heads-up')).toBe('heads up');
    expect(normalizeCanonicalString('realise')).toBe('realize');
    expect(normalizeCanonicalString('friendly neighbours')).toBe('friendly neighbors');
  });

  it('supports apostrophe-less mobile contractions and numbers/percent', () => {
    expect(normalizeCanonicalString('dont cant wont im ive wouldve shouldve didnt')).toBe(
      'do not can not will not i am i have would have should have did not',
    );
    expect(normalizeToCanonicalWords('0 1 11 15 20 30 40 50%')).toEqual([
      'zero',
      'one',
      'eleven',
      'fifteen',
      'twenty',
      'thirty',
      'forty',
      'fifty',
      'percent',
    ]);
  });

  it('does NOT falsely expand contracted would/is before just or never', () => {
    expect(normalizeCanonicalString("I'd just stay home")).toBe('i would just stay home');
    expect(normalizeCanonicalString("it's just a test")).toBe('it is just a test');
    expect(normalizeCanonicalString("it's never too late")).toBe('it is never too late');
    // Still expands unambiguously before past participles
    expect(normalizeCanonicalString("we'd had alerts and it's been ages")).toBe(
      'we had had alerts and it has been ages',
    );
  });
});

describe('engine/diff — 3-state Smart Cloze (Exact / Amber Near-Miss / Wrong)', () => {
  it('accepts exact matches and contraction equivalents as green exact', () => {
    const ok = evaluateCloze('  Depends On! ', ['depends on']);
    expect(ok.status).toBe('exact');
    expect(ok.isCorrect).toBe(true);

    const mobile = evaluateCloze('wouldve', ["would've", 'would have']);
    expect(mobile.status).toBe('exact');
    expect(mobile.isCorrect).toBe(true);
  });

  it('flags 1-letter typos and spoken homophones as Amber near_miss', () => {
    const typo = evaluateCloze('depens on', ['depends on']);
    expect(typo.status).toBe('near_miss');
    expect(typo.isNearMiss).toBe(true);
    expect(typo.isCorrect).toBe(false);

    const homophone1 = evaluateCloze('here back', ['hear back']);
    expect(homophone1.status).toBe('near_miss');

    const homophone2 = evaluateCloze('would of', ["would've", 'would have']);
    expect(homophone2.status).toBe('near_miss');
  });

  it('strictly rejects genuine ES->EN grammatical calques, distractors, and real preposition/plural/modal/tense changes as wrong', () => {
    const calque = evaluateCloze('depends of', ['depends on']);
    expect(calque.status).toBe('wrong');
    expect(calque.isNearMiss).toBe(false);

    // Preposition swap inside multi-word phrase
    expect(evaluateCloze('depends in', ['depends on']).status).toBe('wrong');
    expect(evaluateCloze('in my way', ['on my way']).status).toBe('wrong');

    // Uncountable plural & 3rd-person -s inflection traps
    expect(evaluateCloze('advices', ['advice']).status).toBe('wrong');
    expect(evaluateCloze('depend on', ['depends on']).status).toBe('wrong');

    // Modal & irregular verb participle swaps
    expect(evaluateCloze("could've", ["would've", 'would have']).status).toBe('wrong');
    expect(evaluateCloze('has ran', ['has run']).status).toBe('wrong');

    // Explicit card distractors MUST be rejected even if homophone-like
    const distractorHit = evaluateCloze('suppose to', ['supposed to'], {
      distractors: ['suppose to', 'supposed of', 'supposing to'],
    });
    expect(distractorHit.status).toBe('wrong');
    expect(distractorHit.isNearMiss).toBe(false);

    // Multiple-choice mode disables near_miss completely
    const choiceNoNearMiss = evaluateCloze('depens on', ['depends on'], { allowNearMiss: false });
    expect(choiceNoNearMiss.status).toBe('wrong');
    expect(choiceNoNearMiss.isNearMiss).toBe(false);

    const agreeCalque = evaluateCloze('I am agree', ['I agree']);
    expect(agreeCalque.status).toBe('wrong');

    const empty = evaluateCloze('   ', ['depends on']);
    expect(empty.status).toBe('wrong');
  });
});

describe('engine/diff — dictation diff & progressive hints', () => {
  it('accepts equivalent contractions and missing punctuation as exact match', () => {
    const target = "We would've caught it earlier if we'd had alerts on that queue.";
    const user = 'we would have caught it earlier if we had had alerts on that queue';
    const result = evaluateDictation(user, target);
    expect(result.status).toBe('exact');
    expect(result.isExactMatch).toBe(true);
    expect(result.accuracy).toBe(1);
  });

  it('classifies minor 1-word slip in long sentence as Amber near_miss', () => {
    const target = 'I am really excited about the technical problems your team is tackling this year.';
    const user = 'I am really exited about the technical problems your team is tackling this year';
    const result = evaluateDictation(user, target);
    expect(result.status).toBe('near_miss');
    expect(result.isNearMiss).toBe(true);
    expect(result.suggestedRating).toBe(2);
  });

  it('NEVER marks a missing full word as Amber near_miss (fixes [].every() bug on short and long sentences)', () => {
    const shortRes = evaluateDictation('It depends the budget', 'It depends on the budget.');
    expect(shortRes.isNearMiss).toBe(false);
    expect(shortRes.status).toBe('wrong');
    expect(shortRes.missingWords).toContain('on');

    const longRes = evaluateDictation(
      'I have been meaning to look that bug since yesterday morning',
      "I've been meaning to look into that bug since yesterday morning.",
    );
    expect(longRes.isNearMiss).toBe(false);
    expect(longRes.status).toBe('wrong');
    expect(longRes.missingWords).toContain('into');

    // Grammatical preposition substitution in dictation must also NOT be near_miss
    const prepSwap = evaluateDictation('It depends in the budget', 'It depends on the budget.');
    expect(prepSwap.isNearMiss).toBe(false);
    expect(prepSwap.status).toBe('wrong');
  });

  it('builds progressive first-letter hints and deterministic non-colliding choices', () => {
    expect(buildFirstLetterHint('hear back')).toBe('h___ b___');
    expect(buildFirstLetterHint('I agree')).toBe('I a____');

    const opts = buildChoiceOptions({
      id: 'ba-001',
      cloze_answer: 'nice to',
      accepted_answers: ['nice to'],
      distractors: ['nice for', 'good of', 'nice to', 'nice at'],
      trap_category: 'connected_speech',
    });
    expect(opts).toHaveLength(4);
    expect(opts).toContain('nice to');
    expect(new Set(opts).size).toBe(4);
  });
});
