import { describe, expect, it } from 'vitest';
import {
  buildDiagnosticSummary,
  computeStudyStreak,
  computeWeaknessRadar,
  type ReviewLogEntry,
} from '../engine/weakness';

describe('engine/weakness — Weakness Radar, Assist floor & Viral Diagnostic', () => {
  it('never marks unmeasured ("Sin datos") categories as weakestCategory above measured ones', () => {
    const logs: ReviewLogEntry[] = [
      {
        cardId: 'ba-001',
        packId: 'basics-everyday-a2',
        trapCategory: 'connected_speech',
        rating: 3,
        mode: 'cloze',
        wasCorrect: true,
        reviewedAt: '2026-06-10T10:00:00.000Z',
      },
    ];

    const radar = computeWeaknessRadar(logs, null);
    // Only connected_speech has data (sampleCount=1); other 4 have sampleCount=0!
    expect(radar.weakestCategory).toBe('connected_speech');
    const unmeasured = radar.stats.find((s) => s.category === 'false_friends')!;
    expect(unmeasured.sampleCount).toBe(0);

    // When zero reviews & zero diagnostics, weakestCategory is null
    const emptyRadar = computeWeaknessRadar([], null);
    expect(emptyRadar.weakestCategory).toBeNull();
  });

  it('enforces 0.35 weakness floor when user relies on hints or choices', () => {
    const hintedLogs: ReviewLogEntry[] = [1, 2, 3, 4, 5].map((d) => ({
      cardId: `ba-00${d}`,
      packId: 'basics-everyday-a2',
      trapCategory: 'phrasal_verbs',
      rating: 3,
      mode: 'choices',
      assistLevel: 'choices',
      wasCorrect: true,
      reviewedAt: `2026-06-0${d}T10:00:00.000Z`,
    }));

    const radar = computeWeaknessRadar(hintedLogs, null);
    const pv = radar.stats.find((s) => s.category === 'phrasal_verbs')!;
    // 0.35 floor means mastery cannot exceed 65% when solved with choices/hints
    expect(pv.weaknessScore).toBeGreaterThanOrEqual(35);
    expect(pv.masteryScore).toBeLessThanOrEqual(65);
  });

  it('builds shareable Wordle-style emoji strip and archetype per challenge slug', () => {
    const summary = buildDiagnosticSummary(
      [
        { cardId: 'do-001', trapCategory: 'connected_speech', isCorrect: true },
        { cardId: 'do-002', trapCategory: 'prepositions_es_en', isCorrect: false, isNearMiss: true },
        { cardId: 'do-003', trapCategory: 'phrasal_verbs', isCorrect: true },
        { cardId: 'do-004', trapCategory: 'tenses_auxiliaries', isCorrect: false },
        { cardId: 'do-005', trapCategory: 'false_friends', isCorrect: true },
      ],
      new Date('2026-06-10T10:00:00Z'),
      { challengeSlug: 'oido' },
    );

    expect(summary.score).toBe(3);
    expect(summary.emojiStrip).toBe('🟢🟡🟢🔴🟢');
    expect(summary.archetypeTitleEs).toBe('Lector en Despegue');
    expect(summary.shareText).toContain('Destraba');
    expect(summary.shareText).toContain('🟢🟡🟢🔴🟢');
  });

  it('averages multiple diagnostic answers in the same category and deduplicates weakCategories/strongCategories', () => {
    const summary = buildDiagnosticSummary(
      [
        { cardId: 'x-1', trapCategory: 'prepositions_es_en', isCorrect: true },
        { cardId: 'x-2', trapCategory: 'prepositions_es_en', isCorrect: false },
        { cardId: 'x-3', trapCategory: 'prepositions_es_en', isCorrect: false },
        { cardId: 'x-4', trapCategory: 'false_friends', isCorrect: true },
        { cardId: 'x-5', trapCategory: 'false_friends', isCorrect: true },
      ],
      new Date('2026-06-10T10:00:00Z'),
      { challengeSlug: 'calcos' },
    );

    // Deduplicated categories
    expect(summary.weakCategories).toEqual(['prepositions_es_en']);
    expect(summary.strongCategories).toEqual(['prepositions_es_en', 'false_friends']);
    expect(summary.diagnosisEs).not.toContain('Preposiciones ES→EN y Preposiciones ES→EN');

    // Radar averages all 3 prepositions_es_en answers: (0.15 + 0.9 + 0.9) / 3 = 0.65 -> 65
    const radar = computeWeaknessRadar([], summary);
    const prepStat = radar.stats.find((s) => s.category === 'prepositions_es_en')!;
    expect(prepStat.sampleCount).toBe(3);
    expect(prepStat.weaknessScore).toBe(65);
    expect(radar.weakestCategory).toBe('prepositions_es_en');
  });

  it('computes consecutive study streak accurately', () => {
    const logs: ReviewLogEntry[] = [
      {
        cardId: 'ba-001',
        packId: 'basics-everyday-a2',
        trapCategory: 'connected_speech',
        rating: 3,
        mode: 'cloze',
        wasCorrect: true,
        reviewedAt: '2026-06-10T15:00:00',
      },
      {
        cardId: 'ba-002',
        packId: 'basics-everyday-a2',
        trapCategory: 'connected_speech',
        rating: 3,
        mode: 'cloze',
        wasCorrect: true,
        reviewedAt: '2026-06-09T18:00:00',
      },
    ];
    expect(computeStudyStreak(logs, new Date('2026-06-10T20:00:00'))).toBe(2);
    expect(computeStudyStreak(logs, new Date('2026-06-12T09:00:00'))).toBe(0);
  });
});
