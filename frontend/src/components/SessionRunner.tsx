import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Eye,
  Flag,
  Flame,
  Keyboard,
  Lightbulb,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { buildFeedbackUrl } from '../config/links';
import { audioPlayer } from '../engine/audioPlayer';
import {
  buildChoiceOptions,
  buildFirstLetterHint,
  evaluateCloze,
  evaluateDictation,
  type ClozeResult,
  type DictationResult,
} from '../engine/diff';
import {
  maxAllowedGradeForAssist,
  previewRatings,
  reviewCardState,
  type AssistLevel,
  type ReviewGrade,
  type SessionCardItem,
  type StoredCardState,
} from '../engine/fsrs';
import { soundEffects } from '../engine/soundEffects';
import type { ReviewLogEntry } from '../engine/weakness';
import {
  COMFORT_TIER_META,
  TRAP_CATEGORY_LABELS,
  VOICE_LABELS,
  type CadenceCard,
  type ComfortTier,
  type TrapCategory,
} from '../types/content';
import { ConnectedSpeechMap } from './ConnectedSpeechMap';
import { ConfettiBurst, TierIllustration } from './DestrabaIcons';
import {
  GlossaryPopover,
  GlossaryText,
  hasVisibleGlossaryTerm,
  useGlossaryPopover,
} from './GlossaryText';
import { LiveAudioControls } from './LiveAudioControls';
import { VoiceCompareAB } from './VoiceCompareAB';

interface SessionRunnerProps {
  title: string;
  queue: SessionCardItem[];
  allTrackCards: readonly CadenceCard[];
  comfortTier: ComfortTier;
  initialMode: 'cloze' | 'dictation';
  classicRatings: boolean;
  showTechnicalLabels: boolean;
  keyboardDisabled: boolean;
  onComfortTierChange: (tier: ComfortTier) => void;
  onModeChange: (mode: 'cloze' | 'dictation') => void;
  onCardReviewed: (nextState: StoredCardState, log: Omit<ReviewLogEntry, 'id'>) => Promise<void>;
  onExit: () => void;
  onRestartAnother: () => void;
}

const RATING_BUTTON_STYLES: Record<ReviewGrade, string> = {
  1: 'border-rose-500/40 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20 light:bg-rose-50 light:text-rose-800',
  2: 'border-amber-500/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20 light:bg-amber-50 light:text-amber-800',
  3: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20 light:bg-emerald-50 light:text-emerald-800',
  4: 'border-sky-500/40 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20 light:bg-sky-50 light:text-sky-800',
};

const TIERS: ComfortTier[] = ['guided', 'assisted', 'pro'];

const GUIDED_CATEGORY_NUDGE_ES: Record<TrapCategory, string> = {
  prepositions_es_en:
    'Ojo con la preposición exacta en inglés: no siempre se traduce literal desde el español.',
  phrasal_verbs:
    'Escucha con atención la combinación de verbo + partícula que suena junta en el audio.',
  connected_speech:
    'Las palabras suenan muy pegadas a velocidad natural; pon el audio en Claro para distinguirlas.',
  tenses_auxiliaries:
    'Fíjate en el auxiliar o la forma exacta del verbo que encaja con la frase.',
  false_friends:
    'Cuidado con el parecido al español: la opción más literal suele ser la trampa.',
};

export function SessionRunner({
  title,
  queue,
  allTrackCards,
  comfortTier,
  initialMode,
  classicRatings,
  showTechnicalLabels,
  keyboardDisabled,
  onComfortTierChange,
  onModeChange,
  onCardReviewed,
  onExit,
  onRestartAnother,
}: SessionRunnerProps) {
  const [index, setIndex] = useState(0);
  const [proMode, setProMode] = useState<'cloze' | 'dictation'>(initialMode);
  const [input, setInput] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [clozeResult, setClozeResult] = useState<ClozeResult | null>(null);
  const [dictationResult, setDictationResult] = useState<DictationResult | null>(null);

  // Support ladder state per card
  const [hintStep, setHintStep] = useState<0 | 1 | 2 | 3>(0);
  const [forceChoices, setForceChoices] = useState(false);
  const [wrongChoiceAttempts, setWrongChoiceAttempts] = useState<string[]>([]);
  const [assistLevel, setAssistLevel] = useState<AssistLevel>('none');

  const [playingTrack, setPlayingTrack] = useState<'normal' | 'slow' | 'unlock' | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [sessionStats, setSessionStats] = useState({ reviewed: 0, correct: 0 });
  const [sessionStreak, setSessionStreak] = useState(0);
  const [feedbackPulse, setFeedbackPulse] = useState<'correct' | 'wrong' | null>(null);
  const [finished, setFinished] = useState(false);

  const playSeqRef = useRef(0);
  const isSubmittingRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const { activeTerm, setActiveTerm } = useGlossaryPopover();

  const item = queue[index];

  // Determine whether this card currently uses multiple-choice interaction:
  // - Guided tier: choices for new/learning cards; evolves smoothly to Cloze once graduated to 'review' (unless forceChoices)
  // - Assisted tier: switches to choices when user reaches Progressive Hint #3
  const usingChoices = Boolean(
    item &&
      ((comfortTier === 'guided' && (item.state.scheduleStatus !== 'review' || forceChoices)) ||
        (comfortTier === 'assisted' && hintStep >= 3) ||
        forceChoices),
  );

  const activeInputMode: 'choices' | 'cloze' | 'dictation' = usingChoices
    ? 'choices'
    : comfortTier === 'pro'
      ? proMode
      : 'cloze';

  // Deduplicated Cache API prefetch for next 2 cards
  useEffect(() => {
    const upcomingUrls: string[] = [];
    for (let offset = 0; offset <= 2; offset++) {
      const target = queue[index + offset];
      if (target) {
        upcomingUrls.push(target.card.audio_normal, target.card.audio_slow);
      }
    }
    void audioPlayer.preload(upcomingUrls);
  }, [index, queue]);

  useEffect(() => {
    return () => {
      playSeqRef.current++;
      audioPlayer.stop();
    };
  }, []);

  const playAudio = useCallback(async (url: string, kind: 'normal' | 'slow') => {
    const seq = ++playSeqRef.current;
    setAudioError(null);
    setPlayingTrack(kind);
    try {
      await audioPlayer.play(url);
    } catch {
      if (seq === playSeqRef.current) {
        setAudioError(
          !navigator.onLine
            ? 'Sin conexión y este audio no está descargado todavía. Puedes bajar el pack en Rutas.'
            : 'Toca Natural o Claro para escuchar la frase.',
        );
      }
    } finally {
      if (seq === playSeqRef.current) {
        setPlayingTrack(null);
      }
    }
  }, []);

  const playSlowToFast = useCallback(async (slowUrl: string, normalUrl: string) => {
    const seq = ++playSeqRef.current;
    setAudioError(null);
    setPlayingTrack('unlock');
    try {
      await audioPlayer.playSlowThenFast(slowUrl, normalUrl, 350);
    } catch {
      if (seq === playSeqRef.current) {
        setAudioError('No se pudo reproducir la secuencia Lento → Rápido.');
      }
    } finally {
      if (seq === playSeqRef.current) {
        setPlayingTrack(null);
      }
    }
  }, []);

  // Reset card state and auto-play (Guided starts with Claro; Assisted/Pro start with Natural)
  useEffect(() => {
    if (!item || finished) return;
    isSubmittingRef.current = false;
    setInput('');
    setRevealed(false);
    setClozeResult(null);
    setDictationResult(null);
    setHintStep(0);
    setForceChoices(false);
    setWrongChoiceAttempts([]);
    setAssistLevel('none');
    setAudioError(null);
    setActiveTerm(null);
    setFeedbackPulse(null);

    const startSlow = comfortTier === 'guided';
    void playAudio(
      startSlow ? item.card.audio_slow : item.card.audio_normal,
      startSlow ? 'slow' : 'normal',
    );
    if (!startSlow) {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, item?.card.id, finished]);

  const choices = useMemo(() => {
    if (!item) return [];
    return buildChoiceOptions(item.card, allTrackCards);
  }, [item, allTrackCards]);

  const ratings = useMemo(() => {
    if (!item) return [];
    return previewRatings(item.state, new Date(), assistLevel);
  }, [item, assistLevel]);

  const suggestedGrade = useMemo<ReviewGrade>(() => {
    if (!revealed || !item) return 3;
    const maxAllowed = maxAllowedGradeForAssist(assistLevel, item.state.scheduleStatus);
    let raw: ReviewGrade = 1;
    if (assistLevel === 'revealed') {
      raw = 1;
    } else if (activeInputMode === 'dictation' && dictationResult) {
      raw = dictationResult.suggestedRating;
    } else if (clozeResult) {
      if (clozeResult.status === 'exact') {
        raw = wrongChoiceAttempts.length > 0 || assistLevel === 'hint' ? 2 : 3;
      } else if (clozeResult.status === 'near_miss') {
        raw = 2;
      }
    }
    return Math.min(raw, maxAllowed) as ReviewGrade;
  }, [revealed, item, assistLevel, activeInputMode, dictationResult, clozeResult, wrongChoiceAttempts.length]);

  const handleToggleProMode = (nextMode: 'cloze' | 'dictation') => {
    setProMode(nextMode);
    onModeChange(nextMode);
    if (!revealed) {
      setInput('');
      setTimeout(() => inputRef.current?.focus(), 40);
    }
  };

  const handleAdvanceHint = () => {
    if (revealed || hintStep >= 3) return;
    const next = (hintStep + 1) as 1 | 2 | 3;
    setHintStep(next);
    setAssistLevel((prev) => (prev === 'revealed' ? prev : next === 3 ? 'choices' : 'hint'));
  };

  const handlePickChoice = (opt: string) => {
    if (!item || revealed) return;
    // Clicking an explicit choice option never gets Amber near-miss
    const res = evaluateCloze(opt, item.card.accepted_answers, {
      distractors: item.card.distractors,
      allowNearMiss: false,
    });
    setAssistLevel((prev) => (prev === 'revealed' ? prev : 'choices'));

    if (res.isCorrect) {
      setInput(opt);
      setClozeResult(res);
      setDictationResult(null);
      setRevealed(true);
      setFeedbackPulse('correct');
      setSessionStreak((s) => (wrongChoiceAttempts.length === 0 ? s + 1 : 1));
      soundEffects.playCorrect();
    } else if (comfortTier === 'guided') {
      // Guided mode: gentle 1-line nudge without spoiling the answer and let learner retry until green
      if (!wrongChoiceAttempts.includes(opt)) {
        setWrongChoiceAttempts((prev) => [...prev, opt]);
      }
      setSessionStreak(0);
      setFeedbackPulse('wrong');
      setTimeout(() => setFeedbackPulse(null), 260);
      soundEffects.playSoftNudge();
    } else {
      setInput(opt);
      setClozeResult(res);
      setDictationResult(null);
      setRevealed(true);
      setSessionStreak(0);
      setFeedbackPulse('wrong');
      soundEffects.playSoftNudge();
    }
  };

  const handleCheckAnswer = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!item || revealed) return;

    if (activeInputMode === 'dictation') {
      const res = evaluateDictation(input, item.card.text);
      setDictationResult(res);
      setClozeResult(null);
      if (res.status === 'exact') {
        setSessionStreak((s) => s + 1);
        setFeedbackPulse('correct');
        soundEffects.playCorrect();
      } else if (res.status === 'near_miss') {
        soundEffects.playNearMiss();
      } else {
        setSessionStreak(0);
        setFeedbackPulse('wrong');
        soundEffects.playSoftNudge();
      }
    } else {
      const res = evaluateCloze(input, item.card.accepted_answers, {
        distractors: item.card.distractors,
      });
      setClozeResult(res);
      setDictationResult(null);
      if (res.status === 'exact') {
        setSessionStreak((s) => s + 1);
        setFeedbackPulse('correct');
        soundEffects.playCorrect();
      } else if (res.status === 'near_miss') {
        soundEffects.playNearMiss();
      } else {
        setSessionStreak(0);
        setFeedbackPulse('wrong');
        soundEffects.playSoftNudge();
      }
    }
    setRevealed(true);
  };

  const handleRevealDirectly = () => {
    if (!item || revealed) return;
    setAssistLevel('revealed');
    setSessionStreak(0);
    if (activeInputMode === 'dictation') {
      setDictationResult(evaluateDictation('', item.card.text));
    } else {
      setClozeResult({
        status: 'wrong',
        isCorrect: false,
        isNearMiss: false,
        matchedAnswer: null,
        normalizedInput: '',
        expectedCanonical: item.card.cloze_answer,
      });
    }
    setRevealed(true);
  };

  const handleGrade = useCallback(
    async (grade: ReviewGrade) => {
      if (!item || !revealed || isSubmittingRef.current) return;
      isSubmittingRef.current = true;
      playSeqRef.current++;
      audioPlayer.stop();

      try {
        const now = new Date();
        const { nextState, effectiveGrade } = reviewCardState(
          item.state,
          grade,
          now,
          activeInputMode,
          assistLevel,
        );
        const wasCorrect =
          activeInputMode === 'dictation'
            ? Boolean(
                dictationResult?.isExactMatch ||
                  (dictationResult && dictationResult.accuracy >= 0.85),
              )
            : Boolean(clozeResult?.isCorrect);

        await onCardReviewed(nextState, {
          cardId: item.card.id,
          packId: item.packId,
          trapCategory: item.card.trap_category,
          rating: effectiveGrade,
          mode: activeInputMode,
          assistLevel,
          wasCorrect,
          reviewedAt: now.toISOString(),
        });

        setSessionStats((prev) => ({
          reviewed: prev.reviewed + 1,
          correct: prev.correct + (effectiveGrade >= 3 ? 1 : 0),
        }));

        if (index + 1 < queue.length) {
          setIndex(index + 1);
        } else {
          setFinished(true);
          soundEffects.playComplete();
        }
      } finally {
        isSubmittingRef.current = false;
      }
    },
    [
      item,
      revealed,
      activeInputMode,
      assistLevel,
      clozeResult,
      dictationResult,
      onCardReviewed,
      index,
      queue.length,
    ],
  );

  // Hardened keyboard shortcuts:
  // - Disabled while SettingsModal is open
  // - Ignores Ctrl/Meta/Alt and key-repeat
  // - NEVER hijacks Space or Shift+Space inside INPUT/TEXTAREA/BUTTON/A
  useEffect(() => {
    if (keyboardDisabled || !item || finished) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName ?? '';
      const isEditable = tag === 'INPUT' || tag === 'TEXTAREA' || Boolean(target?.isContentEditable);
      const isInteractive = isEditable || tag === 'BUTTON' || tag === 'A' || tag === 'SELECT';

      if (e.code === 'Space' && !isInteractive) {
        e.preventDefault();
        if (e.shiftKey) {
          void playAudio(item.card.audio_slow, 'slow');
        } else {
          void playAudio(item.card.audio_normal, 'normal');
        }
        return;
      }

      if (revealed && !isEditable) {
        const allowedKeys = classicRatings ? ['1', '2', '3', '4'] : ['1', '2', '3'];
        if (allowedKeys.includes(e.key)) {
          const grade = Number(e.key) as ReviewGrade;
          const ratingEntry = ratings.find((r) => r.grade === grade);
          if (ratingEntry?.disabledByAssist) return;
          e.preventDefault();
          void handleGrade(grade);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [keyboardDisabled, item, finished, revealed, classicRatings, ratings, playAudio, handleGrade]);

  if (queue.length === 0) {
    return (
      <section className="mx-auto max-w-xl py-10 text-center">
        <p className="text-lg font-semibold text-white light:text-slate-900">
          No hay tarjetas disponibles todavía para esta ruta.
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Si estás sin conexión, descarga primero este pack desde la pestaña Rutas.
        </p>
        <button
          type="button"
          onClick={onExit}
          className="mt-4 min-h-11 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950"
        >
          Volver a Hoy
        </button>
      </section>
    );
  }

  if (finished) {
    const pct =
      sessionStats.reviewed > 0
        ? Math.round((sessionStats.correct / sessionStats.reviewed) * 100)
        : 0;
    return (
      <section className="mx-auto max-w-xl py-6">
        <div className="surface-card animate-card-enter relative overflow-hidden rounded-3xl p-6 text-center sm:p-8">
          <ConfettiBurst />
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400 light:bg-emerald-100 light:text-emerald-700">
            <Sparkles className="h-7 w-7" />
          </div>
          <h2 className="mt-4 text-2xl font-extrabold text-[var(--ink-primary)]">
            ¡Ronda completada!
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">{title}</p>

          <div className="mt-6 grid grid-cols-2 gap-3">
            <div className="surface-subtle rounded-xl p-4">
              <p className="text-2xl font-extrabold text-emerald-400 light:text-emerald-700">
                {sessionStats.reviewed}
              </p>
              <p className="text-xs text-[var(--ink-secondary)]">Frases entrenadas</p>
            </div>
            <div className="surface-subtle rounded-xl p-4">
              <p className="text-2xl font-extrabold text-sky-400 light:text-sky-700">{pct}%</p>
              <p className="text-xs text-[var(--ink-secondary)]">Captadas con soltura</p>
            </div>
          </div>

          <p className="mt-4 text-xs text-[var(--ink-secondary)]">
            Tu progreso y tus próximos repasos inteligentes quedaron guardados en tu dispositivo.
          </p>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={onRestartAnother}
              className="btn-tactile min-h-12 flex-1 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-stone-950 hover:bg-emerald-400"
            >
              Hacer otra ronda de 5 min
            </button>
            <button
              type="button"
              onClick={onExit}
              className="btn-tactile min-h-12 flex-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-4 py-2.5 text-sm font-semibold text-[var(--ink-primary)]"
            >
              Volver a Hoy
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (!item) return null;

  const { card } = item;
  const [beforeBlank = '', afterBlank = ''] = card.cloze_prompt.split('___');
  const hasVisibleGlossary = hasVisibleGlossaryTerm([beforeBlank, afterBlank], card.glossary);
  const wordHintCount = card.cloze_answer.trim().split(/\s+/).length;
  const voiceMeta = VOICE_LABELS[card.voice_id];
  const visibleRatings = classicRatings ? ratings : ratings.slice(0, 3);
  const remainingCards = Math.max(0, queue.length - index - 1);

  return (
    <section className="mx-auto max-w-2xl space-y-4 py-2">
      {/* Top session bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onExit}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Salir
        </button>

        <div className="text-center">
          <div className="flex items-center justify-center gap-2">
            <p className="text-xs font-semibold text-[var(--ink-primary)]">{title}</p>
            {sessionStreak >= 2 && (
              <span className="animate-success-pop inline-flex items-center gap-1 rounded-full bg-amber-500/18 px-2 py-0.5 text-[11px] font-bold text-amber-300 light:bg-amber-100 light:text-amber-900">
                <Flame className="h-3 w-3 text-amber-400 light:text-amber-600" />
                {sessionStreak} seguidas
              </span>
            )}
          </div>
          <p className="text-[11px] text-[var(--ink-muted)]">
            Frase {index + 1} de {queue.length} · {card.cefr} ·{' '}
            {TRAP_CATEGORY_LABELS[card.trap_category].shortLabel}
          </p>
        </div>

        {/* 3-Tier Support Ladder Switcher (animated custom SVG icons, 40x40+ mobile targets) */}
        <div
          className="surface-subtle inline-flex rounded-xl p-0.5 text-xs"
          role="group"
          aria-label="Nivel de apoyo"
        >
          {TIERS.map((tier) => {
            const meta = COMFORT_TIER_META[tier];
            const active = comfortTier === tier;
            return (
              <button
                key={tier}
                type="button"
                onClick={() => onComfortTierChange(tier)}
                aria-label={`Nivel de apoyo: ${meta.label}`}
                aria-pressed={active}
                title={meta.label}
                className={`group inline-flex min-h-10 min-w-10 items-center justify-center gap-1.5 rounded-lg px-2 py-1 font-semibold transition duration-150 ${
                  active
                    ? 'bg-emerald-500 text-stone-950 shadow-sm'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <TierIllustration tier={tier} active={active} className="h-6 w-6 shrink-0" />
                <span className="hidden sm:inline">{meta.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Progress bar */}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
        <div
          className="h-full rounded-full bg-emerald-400 transition-all duration-200 light:bg-emerald-600"
          style={{ width: `${((index + (revealed ? 0.5 : 0)) / queue.length) * 100}%` }}
        />
      </div>

      {/* Physical Card Deck Stack (2 subtle stacked layers behind active card that thin down) */}
      <div className="relative pb-3">
        {remainingCards >= 2 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-5 top-3 bottom-0 rounded-2xl border border-[var(--border-surface)] bg-[var(--bg-surface)] opacity-45 transition-all duration-200"
          />
        )}
        {remainingCards >= 1 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-2.5 top-1.5 bottom-1.5 rounded-2xl border border-[var(--border-surface)] bg-[var(--bg-surface)] opacity-75 transition-all duration-200"
          />
        )}

        {/* Active Card */}
        <div
          key={`${card.id}-${index}`}
          className={`surface-card animate-card-enter relative z-10 space-y-5 rounded-2xl p-5 sm:p-6 ${
            feedbackPulse === 'wrong'
              ? 'animate-gentle-shake'
              : feedbackPulse === 'correct'
                ? 'animate-success-pop'
                : ''
          }`}
        >
          {/* Situation + Live Waveform Audio Controls */}
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-block rounded-md bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--ink-secondary)]">
                Situación real
              </span>
              {comfortTier === 'pro' && !revealed && (
                <div className="surface-subtle inline-flex rounded-lg p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => handleToggleProMode('cloze')}
                    className={`min-h-10 rounded-md px-3 font-semibold transition ${
                      proMode === 'cloze'
                        ? 'bg-emerald-500 text-stone-950'
                        : 'text-[var(--ink-secondary)]'
                    }`}
                  >
                    Hueco
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleProMode('dictation')}
                    className={`min-h-10 rounded-md px-3 font-semibold transition ${
                      proMode === 'dictation'
                        ? 'bg-emerald-500 text-stone-950'
                        : 'text-[var(--ink-secondary)]'
                    }`}
                  >
                    Dictado
                  </button>
                </div>
              )}
            </div>

            <p className="text-sm leading-relaxed text-[var(--ink-primary)] sm:text-base">
              {card.situation_es}
            </p>

            <LiveAudioControls
              seedId={card.id}
              normalUrl={card.audio_normal}
              slowUrl={card.audio_slow}
              playingTrack={playingTrack}
              voiceLabel={`${voiceMeta.name} · ${voiceMeta.accent}`}
              showSlowToFast={revealed}
              showShortcuts
              onPlayNormal={() => void playAudio(card.audio_normal, 'normal')}
              onPlaySlow={() => void playAudio(card.audio_slow, 'slow')}
              onPlaySlowToFast={() => void playSlowToFast(card.audio_slow, card.audio_normal)}
            />

            {audioError && (
              <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-300 light:bg-amber-50 light:text-amber-900">
                {audioError}
              </p>
            )}
          </div>

        {/* Active Recall Area (before reveal) */}
        {!revealed && (
          <div className="space-y-3.5">
            {activeInputMode !== 'dictation' && (
              <>
                <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 text-lg leading-relaxed text-slate-100 light:border-slate-200 light:bg-slate-50 light:text-slate-900">
                  <GlossaryText
                    text={beforeBlank}
                    glossary={card.glossary}
                    onTermSelect={setActiveTerm}
                  />
                  <span className="mx-1 inline-block rounded-md border-b-2 border-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 font-semibold text-emerald-300 light:text-emerald-700">
                    {input ||
                      (hintStep >= 1
                        ? buildFirstLetterHint(card.cloze_answer)
                        : `${wordHintCount} ${wordHintCount === 1 ? 'palabra' : 'palabras'}`)}
                  </span>
                  <GlossaryText
                    text={afterBlank}
                    glossary={card.glossary}
                    onTermSelect={setActiveTerm}
                  />
                </div>

                {hasVisibleGlossary && !activeTerm && (
                  <p className="text-[11px] text-sky-400/90 light:text-sky-700">
                    Tip: toca cualquier palabra subrayada en azul para ver su significado sin
                    penalizar tu repaso.
                  </p>
                )}

                <GlossaryPopover item={activeTerm} onClose={() => setActiveTerm(null)} />

                {hintStep >= 2 && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200 light:bg-amber-50 light:text-amber-900">
                    <strong>Sentido en español:</strong> {card.translation_es}
                  </div>
                )}
              </>
            )}

            {/* TIER 1: Smart Choices (Paso a paso or Assisted Hint #3) */}
            {activeInputMode === 'choices' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {choices.map((opt) => {
                    const alreadyWrong = wrongChoiceAttempts.includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={alreadyWrong}
                        onClick={() => handlePickChoice(opt)}
                        className={`min-h-12 rounded-xl border px-4 py-2.5 text-left text-sm font-semibold transition ${
                          alreadyWrong
                            ? 'border-rose-500/40 bg-rose-500/10 text-rose-300/70 line-through'
                            : 'border-slate-700 bg-slate-950/80 text-slate-100 hover:border-emerald-400 hover:bg-emerald-500/10 light:border-slate-300 light:bg-white light:text-slate-900'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>

                {wrongChoiceAttempts.length > 0 && (
                  <div className="space-y-1 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200 light:bg-amber-50 light:text-amber-900">
                    <p>
                      <strong>Pista sin spoiler:</strong>{' '}
                      {GUIDED_CATEGORY_NUDGE_ES[card.trap_category]} Escucha en Claro e intenta
                      otra opción.
                    </p>
                    {wrongChoiceAttempts.length >= 2 && (
                      <p className="text-[11px] opacity-90">
                        <strong>Empieza con:</strong>{' '}
                        <span className="font-mono font-semibold">
                          {buildFirstLetterHint(card.cloze_answer)}
                        </span>{' '}
                        · Sentido: “{card.translation_es}”
                      </p>
                    )}
                  </div>
                )}
              </div>
            ) : activeInputMode === 'cloze' ? (
              <form onSubmit={handleCheckAnswer} className="space-y-3">
                <div className="flex flex-col gap-2.5 sm:flex-row">
                  <input
                    ref={inputRef as React.RefObject<HTMLInputElement>}
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Escribe lo que escuchaste..."
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    className="min-h-12 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 text-base text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none light:border-slate-300 light:bg-white light:text-slate-900"
                  />
                  <button
                    type="submit"
                    disabled={!input.trim()}
                    className="min-h-12 rounded-xl bg-emerald-500 px-5 font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-40"
                  >
                    Comprobar
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {comfortTier === 'assisted' && hintStep < 3 ? (
                    <button
                      type="button"
                      onClick={handleAdvanceHint}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/25 light:bg-amber-50 light:text-amber-800"
                    >
                      <Lightbulb className="h-3.5 w-3.5" />
                      {hintStep === 0
                        ? 'Pista 1: primeras letras'
                        : hintStep === 1
                          ? 'Pista 2: sentido en español'
                          : 'Pista 3: mostrar 4 opciones'}
                    </button>
                  ) : comfortTier === 'guided' && !usingChoices ? (
                    <button
                      type="button"
                      onClick={() => {
                        setForceChoices(true);
                        setAssistLevel('choices');
                      }}
                      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 light:bg-emerald-50 light:text-emerald-800"
                    >
                      Mostrar opciones (tarjeta graduada a escritura)
                    </button>
                  ) : (
                    <span />
                  )}

                  <button
                    type="button"
                    onClick={handleRevealDirectly}
                    className="inline-flex min-h-10 items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 light:hover:text-slate-900"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Revelar respuesta
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleCheckAnswer} className="space-y-3">
                <textarea
                  ref={inputRef as React.RefObject<HTMLTextAreaElement>}
                  rows={3}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      if (input.trim()) handleCheckAnswer();
                    }
                  }}
                  placeholder="Escribe toda la frase que escuchaste (no te preocupes por puntuación o mayúsculas)..."
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3.5 text-base text-white placeholder-slate-500 focus:border-emerald-400 focus:outline-none light:border-slate-300 light:bg-white light:text-slate-900"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="submit"
                    disabled={!input.trim()}
                    className="min-h-11 flex-1 rounded-xl bg-emerald-500 px-5 font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-40"
                  >
                    Comparar dictado (Enter)
                  </button>
                  <button
                    type="button"
                    onClick={handleRevealDirectly}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-700 px-3.5 text-xs text-slate-300 hover:bg-slate-800 light:border-slate-300 light:text-slate-700"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Revelar
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* Reveal & Aha Moment */}
        {revealed && (
          <div className="space-y-4">
            {/* 3-State Feedback Banner */}
            {activeInputMode !== 'dictation' && clozeResult && (
              <div
                className={`rounded-xl border p-4 ${
                  clozeResult.status === 'exact'
                    ? 'border-emerald-500/40 bg-emerald-500/10 light:bg-emerald-50'
                    : clozeResult.status === 'near_miss'
                      ? 'border-amber-500/40 bg-amber-500/10 light:bg-amber-50'
                      : 'border-rose-500/40 bg-rose-500/10 light:bg-rose-50'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold">
                  {clozeResult.status === 'exact' ? (
                    <>
                      <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                      <span className="text-emerald-300 light:text-emerald-800">
                        ¡Exacto! (“{clozeResult.matchedAnswer}”)
                      </span>
                    </>
                  ) : clozeResult.status === 'near_miss' ? (
                    <>
                      <AlertCircle className="h-5 w-5 text-amber-400" />
                      <span className="text-amber-200 light:text-amber-900">
                        {clozeResult.feedbackHintEs ?? '¡Casi! Ojo con la ortografía/sonido.'}{' '}
                        Correcto: “{card.cloze_answer}”
                      </span>
                    </>
                  ) : (
                    <>
                      <XCircle className="h-5 w-5 text-rose-400" />
                      <span className="text-rose-300 light:text-rose-800">
                        Respuesta real: “{card.cloze_answer}”
                        {input.trim() ? ` · Escribiste: “${input.trim()}”` : ''}
                      </span>
                    </>
                  )}
                </div>
              </div>
            )}

            {activeInputMode === 'dictation' && dictationResult && (
              <div
                className={`rounded-xl border p-4 ${
                  dictationResult.status === 'exact'
                    ? 'border-emerald-500/40 bg-emerald-500/10 light:bg-emerald-50'
                    : dictationResult.status === 'near_miss'
                      ? 'border-amber-500/40 bg-amber-500/10 light:bg-amber-50'
                      : 'border-rose-500/40 bg-rose-500/10 light:bg-rose-50'
                }`}
              >
                <div className="mb-2 flex items-center justify-between text-sm font-semibold">
                  <span
                    className={
                      dictationResult.status === 'exact'
                        ? 'text-emerald-300 light:text-emerald-800'
                        : dictationResult.status === 'near_miss'
                          ? 'text-amber-300 light:text-amber-900'
                          : 'text-rose-300 light:text-rose-800'
                    }
                  >
                    {dictationResult.status === 'exact'
                      ? '¡Dictado perfecto!'
                      : dictationResult.status === 'near_miss'
                        ? `¡Casi perfecto! (${Math.round(dictationResult.accuracy * 100)}%)`
                        : `Precisión: ${Math.round(dictationResult.accuracy * 100)}%`}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 text-sm">
                  {dictationResult.tokens.map((tok, i) => {
                    if (tok.status === 'correct') {
                      return (
                        <span
                          key={i}
                          className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-emerald-200 light:text-emerald-900"
                        >
                          {tok.text}
                        </span>
                      );
                    }
                    if (tok.status === 'missing') {
                      return (
                        <span
                          key={i}
                          className="rounded border border-dashed border-amber-400/60 bg-amber-500/15 px-1.5 py-0.5 font-semibold text-amber-200 light:text-amber-900"
                        >
                          +{tok.text}
                        </span>
                      );
                    }
                    if (tok.status === 'extra') {
                      return (
                        <span
                          key={i}
                          className="rounded bg-rose-500/20 px-1.5 py-0.5 text-rose-300 line-through light:text-rose-800"
                        >
                          {tok.text}
                        </span>
                      );
                    }
                    return (
                      <span key={i} className="inline-flex items-center gap-1">
                        <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-rose-300 line-through light:text-rose-800">
                          {tok.text}
                        </span>
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-semibold text-amber-200 light:text-amber-900">
                          {tok.expected}
                        </span>
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Human-friendly Connected Speech Map */}
            <ConnectedSpeechMap
              text={card.text}
              features={card.connected_speech}
              showTechnicalLabels={showTechnicalLabels}
            />

            {/* 1-line ES->EN Micro-rule + Natural Spanish translation */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 light:bg-emerald-50/70">
                <p className="text-[11px] font-semibold tracking-wide text-emerald-400 uppercase light:text-emerald-700">
                  Clave ES→EN
                </p>
                <p className="mt-1 text-sm text-slate-200 light:text-slate-800">
                  {card.micro_rule_es}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 light:border-slate-200 light:bg-slate-50">
                <p className="text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
                  En español natural
                </p>
                <p className="mt-1 text-sm text-slate-200 light:text-slate-800">
                  {card.translation_es}
                </p>
              </div>
            </div>

            {/* Key Vocabulary Glossary Row */}
            {card.glossary && card.glossary.length > 0 && (
              <div className="rounded-xl border border-sky-500/25 bg-sky-500/5 p-3.5 light:bg-sky-50/70">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-sky-400 uppercase light:text-sky-700">
                  <BookOpen className="h-3.5 w-3.5" />
                  Vocabulario clave
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {card.glossary.map((g) => (
                    <span
                      key={g.term}
                      className="rounded-lg border border-sky-500/25 bg-slate-950/60 px-2.5 py-1 text-xs text-slate-200 light:border-sky-200 light:bg-white light:text-slate-800"
                    >
                      <strong className="text-sky-300 light:text-sky-700">{g.term}:</strong>{' '}
                      {g.meaning_es}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Optional 1-tap Voice Compare A/B */}
            <VoiceCompareAB cardId={card.id} nativeAudioUrl={card.audio_normal} />

            {/* Human 3-Button (default) or Classic 4-Button Rating */}
            <div className="space-y-2 border-t border-slate-800 pt-4 light:border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span>¿Cuándo quieres volver a ver esta frase?</span>
                <div className="flex items-center gap-3">
                  <a
                    href={buildFeedbackUrl({
                      kind: 'error_frase',
                      cardId: card.id,
                      packId: item.packId,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-muted)] transition hover:text-amber-300 light:hover:text-amber-700"
                    title="Reportar un error en el audio, texto o traducción de esta frase"
                  >
                    <Flag className="h-3 w-3" />
                    Reportar frase
                  </a>
                  <span className="hidden items-center gap-1 sm:inline-flex">
                    <Keyboard className="h-3.5 w-3.5" />
                    Teclas {classicRatings ? '1–4' : '1–3'}
                  </span>
                </div>
              </div>

              {assistLevel !== 'none' && (
                <p className="text-[11px] text-amber-300/90 light:text-amber-700">
                  {assistLevel === 'revealed'
                    ? 'Como revelaste la respuesta, volverá pronto para reforzarla.'
                    : 'Como usaste opciones/pistas, ajustamos el intervalo para que la domines sin apoyo.'}
                </p>
              )}

              <div
                className={`grid gap-2 ${
                  classicRatings ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'
                }`}
              >
                {visibleRatings.map((r) => {
                  const disabled = Boolean(r.disabledByAssist);
                  const isSuggested =
                    !disabled && r.grade === Math.min(suggestedGrade, classicRatings ? 4 : 3);
                  return (
                    <button
                      key={r.grade}
                      type="button"
                      disabled={disabled}
                      aria-disabled={disabled}
                      title={
                        disabled
                          ? 'Disponible solo cuando resuelves la frase sin pistas ni revelar'
                          : undefined
                      }
                      onClick={() => handleGrade(r.grade)}
                      className={`flex min-h-14 flex-col items-center justify-center rounded-xl border px-2.5 py-2 transition ${
                        disabled
                          ? 'cursor-not-allowed border-slate-800 bg-slate-900/50 text-slate-500 opacity-45 light:border-slate-200 light:bg-slate-100 light:text-slate-400'
                          : RATING_BUTTON_STYLES[r.grade]
                      } ${isSuggested ? 'ring-2 ring-emerald-400/70' : ''}`}
                    >
                      <span className="text-xs font-bold sm:text-sm">
                        {classicRatings ? `${r.shortcut}. ${r.labelEs}` : r.humanLabelEs}
                      </span>
                      <span className="mt-0.5 text-[11px] opacity-80">
                        {disabled ? 'Solo sin apoyo' : r.intervalLabelEs}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
      </div>
    </section>
  );
}
