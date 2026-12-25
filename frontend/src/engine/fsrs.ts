import {
  DEFAULT_MAXIMUM_INTERVAL,
  Rating,
  State,
  dateChrono,
  defaultLearningSteps,
  defaultRelearningSteps,
  defineScheduler,
  schedulerDesiredRetentionMiddleware,
  schedulerFuzzingMiddleware,
  schedulerLearningStepsMiddleware,
  schedulerMaximumIntervalMiddleware,
  schedulerMonotonicIntervalMiddleware,
  schedulerScheduledDaysMiddleware,
  schedulerStatsMiddleware,
  type Grade,
} from 'ts-fsrs';
import { FSRS5Model, migrateFSRS5Parameters } from 'ts-fsrs/models/fsrs-5';
import type { CadenceCard, TrapCategory } from '../types/content';

export type ReviewGrade = 1 | 2 | 3 | 4;
export type ScheduleStatusString = 'new' | 'learning' | 'review';
export type AssistLevel = 'none' | 'choices' | 'hint' | 'revealed';

/**
 * Pure JSON-serializable FSRS-5 card record stored in Dexie and JSON backups.
 * Dates are stored strictly as ISO-8601 strings to eliminate Date/string drift across Export/Import.
 */
export interface StoredCardState {
  cardId: string;
  packId: string;
  trapCategory: TrapCategory;
  stability: number;
  difficulty: number;
  state: number;
  scheduleStatus: ScheduleStatusString;
  dueAt: string;
  lastReviewAt: string | null;
  reps: number;
  lapses: number;
  scheduledDays: number;
  learningStep: number;
  lastMode?: 'cloze' | 'dictation' | 'choices';
}

export interface RatingPreview {
  grade: ReviewGrade;
  labelEs: string;
  humanLabelEs: string;
  shortcut: string;
  intervalLabelEs: string;
  nextDueAt: string;
  disabledByAssist?: boolean;
}

const fsrs5Definition = defineScheduler({
  model: FSRS5Model,
  chrono: dateChrono,
}).use(
  schedulerDesiredRetentionMiddleware,
  schedulerFuzzingMiddleware,
  schedulerStatsMiddleware,
  schedulerScheduledDaysMiddleware,
  schedulerLearningStepsMiddleware,
  schedulerMaximumIntervalMiddleware,
  schedulerMonotonicIntervalMiddleware,
);

const scheduler = fsrs5Definition.create({
  config: {
    weights: migrateFSRS5Parameters(),
    enableShortTerm: true,
    desiredRetention: 0.9,
    learningSteps: defaultLearningSteps,
    relearningSteps: defaultRelearningSteps,
    enableFuzz: false,
    maximumInterval: DEFAULT_MAXIMUM_INTERVAL,
  },
});

const GRADE_TO_FSRS: Record<ReviewGrade, Grade> = {
  1: Rating.Again,
  2: Rating.Hard,
  3: Rating.Good,
  4: Rating.Easy,
};

const GRADE_LABELS: Record<
  ReviewGrade,
  { labelEs: string; humanLabelEs: string; shortcut: string }
> = {
  1: { labelEs: 'Otra vez', humanLabelEs: 'Repasar pronto', shortcut: '1' },
  2: { labelEs: 'Difícil', humanLabelEs: 'Con esfuerzo', shortcut: '2' },
  3: { labelEs: 'Bien', humanLabelEs: '¡La capté!', shortcut: '3' },
  4: { labelEs: 'Fácil', humanLabelEs: 'Súper fácil', shortcut: '4' },
};

function parseValidDate(iso: string, fieldName: string): Date {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid ISO timestamp for ${fieldName}: ${iso}`);
  }
  return date;
}

/**
 * Prevents ts-fsrs `Invalid delta_t` crash when device clock skew or cross-device import
 * causes `now` to be slightly earlier than `lastReviewAt`.
 */
function resolveSafeNow(lastReviewAt: Date | null, now: Date): Date {
  if (lastReviewAt && now.getTime() < lastReviewAt.getTime()) {
    return lastReviewAt;
  }
  return now;
}

function toFsrsCard(stored: StoredCardState) {
  return {
    cardId: stored.cardId,
    stability: stored.stability,
    difficulty: stored.difficulty,
    state: stored.state as State,
    scheduleStatus: stored.scheduleStatus,
    dueAt: parseValidDate(stored.dueAt, 'dueAt'),
    lastReviewAt: stored.lastReviewAt ? parseValidDate(stored.lastReviewAt, 'lastReviewAt') : null,
    reps: stored.reps,
    lapses: stored.lapses,
    scheduledDays: stored.scheduledDays,
    learningStep: stored.learningStep,
  };
}

/**
 * Clean FSRS AssistLevel ceiling:
 * - 'none' (Slow audio & Glossary do NOT penalize): up to 4 (Easy)
 * - 'choices' / 'hint': max 3 (Good) while 'new'/'learning', max 2 (Hard) once graduated to 'review'
 * - 'revealed': max 1 (Again)
 */
export function maxAllowedGradeForAssist(
  assistLevel: AssistLevel,
  scheduleStatus: ScheduleStatusString,
): ReviewGrade {
  if (assistLevel === 'none') return 4;
  if (assistLevel === 'revealed') return 1;
  return scheduleStatus === 'review' ? 2 : 3;
}

export function capGradeForAssist(
  requestedGrade: ReviewGrade,
  assistLevel: AssistLevel,
  scheduleStatus: ScheduleStatusString,
): ReviewGrade {
  const cap = maxAllowedGradeForAssist(assistLevel, scheduleStatus);
  return Math.min(requestedGrade, cap) as ReviewGrade;
}

export function createInitialCardState(
  cardId: string,
  packId: string,
  trapCategory: TrapCategory,
  now: Date = new Date(),
): StoredCardState {
  const fresh = scheduler.newCard({ now, cardId });
  return {
    cardId,
    packId,
    trapCategory,
    stability: fresh.stability,
    difficulty: fresh.difficulty,
    state: fresh.state,
    scheduleStatus: fresh.scheduleStatus as ScheduleStatusString,
    dueAt: fresh.dueAt.toISOString(),
    lastReviewAt: fresh.lastReviewAt ? fresh.lastReviewAt.toISOString() : null,
    reps: fresh.reps,
    lapses: fresh.lapses,
    scheduledDays: fresh.scheduledDays,
    learningStep: fresh.learningStep,
  };
}

export function formatIntervalEs(now: Date, nextDue: Date): string {
  const diffMs = Math.max(0, nextDue.getTime() - now.getTime());
  const minutes = Math.round(diffMs / 60_000);
  if (minutes < 1) return '<1 min';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(diffMs / 3_600_000);
  if (hours < 24) return `${hours} h`;
  const days = Math.round(diffMs / 86_400_000);
  if (days === 1) return '1 día';
  if (days < 14) return `${days} días`;
  if (days < 60) {
    const weeks = Math.round(days / 7);
    return `${weeks} sem`;
  }
  if (days < 365) {
    const months = Math.round(days / 30);
    return months === 1 ? '1 mes' : `${months} meses`;
  }
  const years = Number((days / 365).toFixed(1));
  return years === 1 ? '1 año' : `${years} años`;
}

export function previewRatings(
  stored: StoredCardState,
  now: Date = new Date(),
  assistLevel: AssistLevel = 'none',
): RatingPreview[] {
  const fsrsCard = toFsrsCard(stored);
  const safeNow = resolveSafeNow(fsrsCard.lastReviewAt, now);
  const maxGrade = maxAllowedGradeForAssist(assistLevel, stored.scheduleStatus);
  const grades: ReviewGrade[] = [1, 2, 3, 4];

  return grades.map((grade) => {
    const effective = Math.min(grade, maxGrade) as ReviewGrade;
    const result = scheduler.review({
      card: fsrsCard,
      now: safeNow,
      grade: GRADE_TO_FSRS[effective],
    });
    const meta = GRADE_LABELS[grade];
    return {
      grade,
      labelEs: meta.labelEs,
      humanLabelEs: meta.humanLabelEs,
      shortcut: meta.shortcut,
      intervalLabelEs: formatIntervalEs(safeNow, result.card.dueAt),
      nextDueAt: result.card.dueAt.toISOString(),
      disabledByAssist: grade > maxGrade,
    };
  });
}

export function reviewCardState(
  stored: StoredCardState,
  grade: ReviewGrade,
  now: Date = new Date(),
  mode?: 'cloze' | 'dictation' | 'choices',
  assistLevel: AssistLevel = 'none',
): {
  nextState: StoredCardState;
  effectiveGrade: ReviewGrade;
  wasCapped: boolean;
  intervalLabelEs: string;
} {
  const fsrsCard = toFsrsCard(stored);
  const safeNow = resolveSafeNow(fsrsCard.lastReviewAt, now);
  const effectiveGrade = capGradeForAssist(grade, assistLevel, stored.scheduleStatus);
  const result = scheduler.review({
    card: fsrsCard,
    now: safeNow,
    grade: GRADE_TO_FSRS[effectiveGrade],
  });

  const nextState: StoredCardState = {
    cardId: stored.cardId,
    packId: stored.packId,
    trapCategory: stored.trapCategory,
    stability: Number(result.card.stability.toFixed(6)),
    difficulty: Number(result.card.difficulty.toFixed(6)),
    state: result.card.state,
    scheduleStatus: result.card.scheduleStatus as ScheduleStatusString,
    dueAt: result.card.dueAt.toISOString(),
    lastReviewAt: result.card.lastReviewAt ? result.card.lastReviewAt.toISOString() : safeNow.toISOString(),
    reps: result.card.reps,
    lapses: result.card.lapses,
    scheduledDays: result.card.scheduledDays,
    learningStep: result.card.learningStep,
    lastMode: mode ?? stored.lastMode,
  };

  return {
    nextState,
    effectiveGrade,
    wasCapped: effectiveGrade !== grade,
    intervalLabelEs: formatIntervalEs(safeNow, result.card.dueAt),
  };
}

export function isCardDue(stored: StoredCardState, now: Date = new Date()): boolean {
  return parseValidDate(stored.dueAt, 'dueAt').getTime() <= now.getTime();
}

export interface SessionCardItem {
  card: CadenceCard;
  packId: string;
  state: StoredCardState;
  isNew: boolean;
}

export interface SessionQueueOptions {
  packId?: string;
  packIds?: readonly string[];
  trapCategory?: TrapCategory;
  limit?: number;
  now?: Date;
}

/**
 * Selects a balanced 5-minute daily study queue (default 6 cards), filtered by pack or active route:
 * 1. Overdue / due cards first (most overdue first)
 * 2. Unseen new cards next (ordered by pack priority)
 * 3. If still under limit (e.g. Weakness Sprint), pull upcoming cards soonest due
 */
export function buildSessionQueue(
  cardsWithPack: ReadonlyArray<{ card: CadenceCard; packId: string }>,
  storedStates: ReadonlyMap<string, StoredCardState>,
  options: SessionQueueOptions = {},
): SessionCardItem[] {
  const { packId, packIds, trapCategory, limit = 6, now = new Date() } = options;
  const packIdSet = packIds && packIds.length > 0 ? new Set(packIds) : null;
  const packOrderIndex = packIds
    ? new Map<string, number>(packIds.map((pid, idx) => [pid, idx]))
    : null;

  const filtered = cardsWithPack.filter((item) => {
    if (packId && item.packId !== packId) return false;
    if (packIdSet && !packIdSet.has(item.packId)) return false;
    if (trapCategory && item.card.trap_category !== trapCategory) return false;
    return true;
  });

  if (packOrderIndex) {
    filtered.sort(
      (a, b) => (packOrderIndex.get(a.packId) ?? 999) - (packOrderIndex.get(b.packId) ?? 999),
    );
  }

  const dueItems: SessionCardItem[] = [];
  const newItems: SessionCardItem[] = [];
  const upcomingItems: SessionCardItem[] = [];

  for (const { card, packId: pid } of filtered) {
    const existing = storedStates.get(card.id);
    if (!existing) {
      newItems.push({
        card,
        packId: pid,
        state: createInitialCardState(card.id, pid, card.trap_category, now),
        isNew: true,
      });
    } else if (isCardDue(existing, now)) {
      dueItems.push({ card, packId: pid, state: existing, isNew: false });
    } else {
      upcomingItems.push({ card, packId: pid, state: existing, isNew: false });
    }
  }

  dueItems.sort(
    (a, b) => new Date(a.state.dueAt).getTime() - new Date(b.state.dueAt).getTime(),
  );
  upcomingItems.sort(
    (a, b) => new Date(a.state.dueAt).getTime() - new Date(b.state.dueAt).getTime(),
  );

  const combined = [...dueItems, ...newItems];
  if (combined.length < limit) {
    combined.push(...upcomingItems.slice(0, limit - combined.length));
  }

  return combined.slice(0, limit);
}
