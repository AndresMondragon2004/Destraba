import { describe, expect, it } from 'vitest';
import {
  buildSessionQueue,
  capGradeForAssist,
  createInitialCardState,
  formatIntervalEs,
  previewRatings,
  reviewCardState,
  type StoredCardState,
} from '../engine/fsrs';
import type { CadenceCard } from '../types/content';

function makeDummyCard(id: string, trap: CadenceCard['trap_category'] = 'phrasal_verbs'): CadenceCard {
  return {
    id,
    cefr: 'B2',
    situation_es: 'Situación de prueba para sesión diaria.',
    situation_en: 'Test situation for daily session.',
    text: 'I ran into a caching issue.',
    cloze_prompt: 'I ___ a caching issue.',
    cloze_answer: 'ran into',
    accepted_answers: ['ran into'],
    trap_category: trap,
    micro_rule_es: 'Regla de prueba.',
    translation_es: 'Me topé con un problema de caché.',
    connected_speech: [{ written: 'ran into', spoken_hint: 'ra-nin-tu', phenomenon: 'linking' }],
    voice_id: 'am_michael',
    accent: 'en-US',
    audio_normal: `/audio/remote-standups/${id}_normal.mp3`,
    audio_slow: `/audio/remote-standups/${id}_slow.mp3`,
  };
}

describe('engine/fsrs — FSRS-5 scheduling, clock skew & AssistLevel', () => {
  it('handles backward device clock skew safely without throwing Invalid delta_t', () => {
    const tFuture = new Date('2026-06-10T12:00:00.000Z');
    const initial = createInitialCardState('st-001', 'remote-standups', 'phrasal_verbs', tFuture);
    const reviewed = reviewCardState(initial, 3, tFuture).nextState;

    // Device clock jumped backward by 3 days!
    const tPast = new Date('2026-06-07T12:00:00.000Z');
    const previews = previewRatings(reviewed, tPast);
    expect(previews).toHaveLength(4);

    const next = reviewCardState(reviewed, 3, tPast);
    expect(next.nextState.reps).toBe(2);
    expect(Number.isNaN(new Date(next.nextState.dueAt).getTime())).toBe(false);
  });

  it('caps FSRS grades cleanly by AssistLevel (while slow audio & glossary remain uncapped)', () => {
    expect(capGradeForAssist(4, 'none', 'new')).toBe(4);
    expect(capGradeForAssist(4, 'none', 'review')).toBe(4);

    // Hints/choices cap at Good (3) during new/learning, and Hard (2) during review
    expect(capGradeForAssist(4, 'choices', 'new')).toBe(3);
    expect(capGradeForAssist(4, 'hint', 'learning')).toBe(3);
    expect(capGradeForAssist(4, 'choices', 'review')).toBe(2);
    expect(capGradeForAssist(3, 'hint', 'review')).toBe(2);

    // Revealed always caps at Again (1)
    expect(capGradeForAssist(4, 'revealed', 'new')).toBe(1);
    expect(capGradeForAssist(3, 'revealed', 'review')).toBe(1);

    const now = new Date('2026-06-01T10:00:00.000Z');
    const c = createInitialCardState('ba-001', 'basics-everyday-a2', 'connected_speech', now);
    const graduated = reviewCardState(c, 4, now, 'cloze', 'none').nextState;
    expect(graduated.scheduleStatus).toBe('review');

    const withHint = reviewCardState(graduated, 4, new Date(graduated.dueAt), 'cloze', 'hint');
    expect(withHint.effectiveGrade).toBe(2);
    expect(withHint.wasCapped).toBe(true);
  });

  it('filters buildSessionQueue by active route packIds and respects pack ordering', () => {
    const now = new Date('2026-06-10T12:00:00.000Z');
    const cards = [
      { card: makeDummyCard('st-001', 'phrasal_verbs'), packId: 'remote-standups' },
      { card: makeDummyCard('ba-001', 'phrasal_verbs'), packId: 'basics-everyday-a2' },
      { card: makeDummyCard('tv-001', 'phrasal_verbs'), packId: 'travel-conversation-a2' },
    ];
    const map = new Map<string, StoredCardState>();

    const queue = buildSessionQueue(cards, map, {
      packIds: ['travel-conversation-a2', 'basics-everyday-a2'],
      limit: 6,
      now,
    });
    expect(queue.map((q) => q.card.id)).toEqual(['tv-001', 'ba-001']);
  });

  it('survives JSON round-trip serialization and tracks lapses', () => {
    const day1 = new Date('2026-06-01T10:00:00.000Z');
    const initial = createInitialCardState('st-002', 'remote-standups', 'prepositions_es_en', day1);
    const graduated = reviewCardState(initial, 4, day1).nextState;
    const roundTripped = JSON.parse(JSON.stringify(graduated)) as StoredCardState;
    const failed = reviewCardState(roundTripped, 1, new Date(roundTripped.dueAt)).nextState;

    expect(failed.lapses).toBeGreaterThanOrEqual(1);
    expect(failed.state).toBe(3);
  });

  it('formats intervals cleanly in Spanish', () => {
    const base = new Date('2026-06-01T10:00:00.000Z');
    expect(formatIntervalEs(base, new Date(base.getTime() + 10 * 60_000))).toBe('10 min');
    expect(formatIntervalEs(base, new Date(base.getTime() + 86_400_000))).toBe('1 día');
    expect(formatIntervalEs(base, new Date(base.getTime() + 21 * 86_400_000))).toBe('3 sem');
  });
});
