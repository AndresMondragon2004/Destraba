import {
  TRAP_CATEGORY_LABELS,
  type ChallengeSlug,
  type TrapCategory,
} from '../types/content';
import type { AssistLevel, ReviewGrade } from './fsrs';

export interface ReviewLogEntry {
  id?: number;
  cardId: string;
  packId: string;
  trapCategory: TrapCategory;
  rating: ReviewGrade;
  mode: 'cloze' | 'dictation' | 'choices';
  assistLevel?: AssistLevel;
  wasCorrect: boolean;
  reviewedAt: string;
}

export interface DiagnosticAnswerRecord {
  cardId: string;
  trapCategory: TrapCategory;
  isCorrect: boolean;
  isNearMiss?: boolean;
}

export interface DiagnosticSummary {
  challengeSlug: ChallengeSlug;
  challengeTitleEs: string;
  score: number;
  total: number;
  completedAt: string;
  archetypeTitleEs: string;
  emojiStrip: string;
  weakCategories: TrapCategory[];
  strongCategories: TrapCategory[];
  headlineEs: string;
  diagnosisEs: string;
  shareText: string;
  answers: DiagnosticAnswerRecord[];
}

export interface WeaknessCategoryStat {
  category: TrapCategory;
  label: string;
  shortLabel: string;
  weaknessScore: number; // 0..100 (higher = weaker, needs sprint)
  masteryScore: number; // 0..100 (100 - weaknessScore)
  sampleCount: number;
}

const ALL_CATEGORIES: TrapCategory[] = [
  'prepositions_es_en',
  'phrasal_verbs',
  'connected_speech',
  'tenses_auxiliaries',
  'false_friends',
];

const RATING_ERROR_WEIGHT: Record<ReviewGrade, number> = {
  1: 1.0,
  2: 0.6,
  3: 0.15,
  4: 0.0,
};

/**
 * Rolling Weakness Radar over the last 20 reviews per category with recency weighting:
 * - Applies 0.35 floor when hints/choices were used so mastery never inflates to 100% with scaffolding.
 * - NEVER prioritizes unmeasured ("Sin datos") categories above categories with real samples.
 */
export function computeWeaknessRadar(
  reviewLogs: readonly ReviewLogEntry[],
  diagnostic: DiagnosticSummary | null,
): {
  stats: WeaknessCategoryStat[];
  weakestCategory: TrapCategory | null;
  sprintFallbackCategory: TrapCategory;
  hasData: boolean;
} {
  const byCategory = new Map<TrapCategory, ReviewLogEntry[]>();
  for (const cat of ALL_CATEGORIES) byCategory.set(cat, []);

  const sortedLogs = [...reviewLogs].sort(
    (a, b) => new Date(b.reviewedAt).getTime() - new Date(a.reviewedAt).getTime(),
  );

  for (const log of sortedLogs) {
    const bucket = byCategory.get(log.trapCategory);
    if (bucket && bucket.length < 20) {
      bucket.push(log);
    }
  }

  const hasData = reviewLogs.length > 0 || diagnostic !== null;

  const stats: WeaknessCategoryStat[] = ALL_CATEGORIES.map((category) => {
    const logs = byCategory.get(category) ?? [];
    const diagAnswers = diagnostic?.answers.filter((a) => a.trapCategory === category) ?? [];

    let weightedErrorSum = 0;
    let totalWeight = 0;

    logs.forEach((log, idx) => {
      const recencyWeight = Math.pow(0.88, idx);
      let err = RATING_ERROR_WEIGHT[log.rating];
      // Prevent false 100% mastery when the user relied on choices/hints
      if (log.assistLevel === 'choices' || log.assistLevel === 'hint') {
        err = Math.max(err, 0.35);
      } else if (log.assistLevel === 'revealed') {
        err = Math.max(err, 0.9);
      }
      weightedErrorSum += err * recencyWeight;
      totalWeight += recencyWeight;
    });

    if (diagAnswers.length > 0) {
      const priorWeight = logs.length === 0 ? 1.5 : 0.45;
      const avgDiagErr =
        diagAnswers.reduce(
          (sum, ans) => sum + (ans.isCorrect ? 0.15 : ans.isNearMiss ? 0.45 : 0.9),
          0,
        ) / diagAnswers.length;
      weightedErrorSum += avgDiagErr * priorWeight;
      totalWeight += priorWeight;
    }

    const sampleCount = logs.length + diagAnswers.length;
    const weaknessScore =
      totalWeight > 0
        ? Math.round(Math.min(100, Math.max(0, (weightedErrorSum / totalWeight) * 100)))
        : 0;

    const meta = TRAP_CATEGORY_LABELS[category];
    return {
      category,
      label: meta.label,
      shortLabel: meta.shortLabel,
      weaknessScore,
      masteryScore: sampleCount > 0 ? 100 - weaknessScore : 0,
      sampleCount,
    };
  });

  // CRITICAL: Only pick weakestCategory from categories that actually have data (sampleCount > 0)
  const measured = stats.filter((s) => s.sampleCount > 0);
  measured.sort((a, b) => {
    if (b.weaknessScore !== a.weaknessScore) return b.weaknessScore - a.weaknessScore;
    return b.sampleCount - a.sampleCount;
  });

  const weakestCategory = measured[0]?.category ?? null;
  return {
    stats,
    weakestCategory,
    sprintFallbackCategory: weakestCategory ?? 'connected_speech',
    hasData: measured.length > 0 || hasData,
  };
}

export function buildDiagnosticSummary(
  answers: readonly DiagnosticAnswerRecord[],
  now: Date = new Date(),
  options: { challengeSlug?: ChallengeSlug; challengeTitleEs?: string } = {},
): DiagnosticSummary {
  const challengeSlug: ChallengeSlug = options.challengeSlug ?? 'oido';
  const challengeTitleEs =
    options.challengeTitleEs ??
    (challengeSlug === 'oido'
      ? 'Reto: oído real (60s)'
      : challengeSlug === 'calcos'
        ? 'Reto: calcos ES→EN (60s)'
        : 'Reto: trabajo remoto y tech (60s)');

  const total = answers.length;
  const score = answers.filter((a) => a.isCorrect).length;
  const weakCategories = Array.from(
    new Set(answers.filter((a) => !a.isCorrect).map((a) => a.trapCategory)),
  );
  const strongCategories = Array.from(
    new Set(answers.filter((a) => a.isCorrect).map((a) => a.trapCategory)),
  );

  const emojiStrip = answers
    .map((a) => (a.isCorrect ? '🟢' : a.isNearMiss ? '🟡' : '🔴'))
    .join('');

  let archetypeTitleEs = '';
  let headlineEs = '';
  let diagnosisEs = '';

  if (score === total) {
    archetypeTitleEs = 'Oído de radar';
    headlineEs = 'Oído afilado para inglés real';
    diagnosisEs =
      'Captaste las reducciones y trampas ES→EN sin caer en calcos. Tu mayor ganancia ahora está en entrenar fluidez y soltura al hablar.';
  } else if (score >= 3) {
    archetypeTitleEs = 'Lector en despegue';
    headlineEs = 'Buena base, pero hay fugas puntuales';
    const weakNames = weakCategories.map((c) => TRAP_CATEGORY_LABELS[c].label).join(' y ');
    diagnosisEs = `Entiendes la idea general, pero se te escaparon detalles en ${weakNames}. 5 minutos al día atacando esos patrones cierran la brecha rápido.`;
  } else if (score >= 1) {
    archetypeTitleEs = 'Oído de libro de texto';
    headlineEs = 'Lees bien, pero tu oído aún busca palabras separadas';
    const weakNames = weakCategories
      .slice(0, 3)
      .map((c) => TRAP_CATEGORY_LABELS[c].label)
      .join(', ');
    diagnosisEs = `Es lo más común cuando aprendiste leyendo: en la vida real las palabras se unen y se acortan. Tus prioridades hoy: ${weakNames}.`;
  } else {
    archetypeTitleEs = 'Modo calentamiento';
    headlineEs = '¡Punto de partida perfecto para destrabar el oído!';
    diagnosisEs =
      'Arranca en el nivel "Paso a paso" con audio claro y opciones guiadas: en pocos días notarás cómo las frases dejan de sonar como un bloque rápido.';
  }

  const weakShort =
    weakCategories.length > 0
      ? weakCategories.map((c) => TRAP_CATEGORY_LABELS[c].shortLabel).join(' · ')
      : 'Sin debilidades críticas';

  const shareText = [
    `🎧 Destraba — ${challengeTitleEs}`,
    `${emojiStrip}  ${score}/${total} · Arquetipo: ${archetypeTitleEs}`,
    `Foco detectado: ${weakShort}`,
    `¿Cuántas captas tú sin subtítulos?`,
  ].join('\n');

  return {
    challengeSlug,
    challengeTitleEs,
    score,
    total,
    completedAt: now.toISOString(),
    archetypeTitleEs,
    emojiStrip,
    weakCategories,
    strongCategories,
    headlineEs,
    diagnosisEs,
    shareText,
    answers: [...answers],
  };
}

/**
 * Compute consecutive active study days ending today or yesterday.
 */
export function computeStudyStreak(
  reviewLogs: readonly ReviewLogEntry[],
  now: Date = new Date(),
): number {
  if (reviewLogs.length === 0) return 0;

  const dayKey = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const activeDays = new Set(reviewLogs.map((l) => dayKey(new Date(l.reviewedAt))));
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (!activeDays.has(dayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!activeDays.has(dayKey(cursor))) return 0;
  }

  let streak = 0;
  while (activeDays.has(dayKey(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}
