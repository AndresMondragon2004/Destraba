import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Eye,
  Keyboard,
  Lightbulb,
  Play,
  Sparkles,
  Turtle,
  Volume2,
  XCircle,
} from 'lucide-react';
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
import {
  GlossaryPopover,
  GlossaryText,
  hasVisibleGlossaryTerm,
  useGlossaryPopover,
} from './GlossaryText';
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
    } else if (comfortTier === 'guided') {
      // Guided mode: gentle 1-line nudge without spoiling the answer and let learner retry until green
      if (!wrongChoiceAttempts.includes(opt)) {
        setWrongChoiceAttempts((prev) => [...prev, opt]);
      }
    } else {
      setInput(opt);
      setClozeResult(res);
      setDictationResult(null);
      setRevealed(true);
    }
  };

  const handleCheckAnswer = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!item || revealed) return;

    if (activeInputMode === 'dictation') {
      const res = evaluateDictation(input, item.card.text);
      setDictationResult(res);
      setClozeResult(null);
    } else {
      const res = evaluateCloze(input, item.card.accepted_answers, {
        distractors: item.card.distractors,
      });
      setClozeResult(res);
      setDictationResult(null);
    }
    setRevealed(true);
  };

  const handleRevealDirectly = () => {
    if (!item || revealed) return;
    setAssistLevel('revealed');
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
        <div className="rounded-3xl border border-emerald-500/30 bg-slate-900/90 p-6 text-center shadow-xl sm:p-8 light:border-emerald-300 light:bg-white">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
            <Sparkles className="h-7 w-7" />
          </div>
          <h2 className="mt-4 text-2xl font-bold text-white light:text-slate-950">
            ¡Ronda completada!
          </h2>
          <p className="mt-1 text-sm text-slate-400 light:text-slate-600">{title}</p>

          <div className="mt-6 grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 light:border-slate-200 light:bg-slate-50">
              <p className="text-2xl font-extrabold text-emerald-400 light:text-emerald-700">
                {sessionStats.reviewed}
              </p>
              <p className="text-xs text-slate-400">Frases entrenadas</p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 light:border-slate-200 light:bg-slate-50">
              <p className="text-2xl font-extrabold text-sky-400 light:text-sky-700">{pct}%</p>
              <p className="text-xs text-slate-400">Captadas con soltura</p>
            </div>
          </div>

          <p className="mt-4 text-xs text-slate-400 light:text-slate-600">
            Tu progreso y tus próximos repasos inteligentes quedaron guardados en tu dispositivo.
          </p>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={onRestartAnother}
              className="min-h-12 flex-1 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
            >
              Hacer otra ronda de 5 min
            </button>
            <button
              type="button"
              onClick={onExit}
              className="min-h-12 flex-1 rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800 light:border-slate-300 light:text-slate-700"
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

  return (
    <section className="mx-auto max-w-2xl space-y-4 py-2">
      {/* Top session bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onExit}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-400 hover:bg-slate-800 hover:text-slate-200 light:hover:bg-slate-200 light:hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Salir
        </button>

        <div className="text-center">
          <p className="text-xs font-semibold text-slate-200 light:text-slate-800">{title}</p>
          <p className="text-[11px] text-slate-400">
            Frase {index + 1} de {queue.length} · {card.cefr} ·{' '}
            {TRAP_CATEGORY_LABELS[card.trap_category].shortLabel}
          </p>
        </div>

        {/* 3-Tier Support Ladder Switcher (accessible anytime!) */}
        <div
          className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-0.5 text-xs light:border-slate-200 light:bg-slate-100"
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
                className={`inline-flex min-h-10 min-w-10 items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold transition ${
                  active
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200 light:text-slate-600'
                }`}
              >
                <span aria-hidden="true">{meta.emoji}</span>
                <span className="hidden sm:inline">{meta.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Progress bar */}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800 light:bg-slate-200">
        <div
          className="h-full rounded-full bg-emerald-400 transition-all duration-300"
          style={{ width: `${((index + (revealed ? 0.5 : 0)) / queue.length) * 100}%` }}
        />
      </div>

      {/* Main Card */}
      <div className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900/90 p-5 shadow-xl sm:p-6 light:border-slate-200 light:bg-white">
        {/* Situation + Clean Audio Controls */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-block rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300 light:bg-slate-100 light:text-slate-600">
              Situación real
            </span>
            {comfortTier === 'pro' && !revealed && (
              <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-xs light:border-slate-200 light:bg-slate-100">
                <button
                  type="button"
                  onClick={() => handleToggleProMode('cloze')}
                  className={`min-h-10 rounded-md px-3 font-medium ${
                    proMode === 'cloze'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-400 light:text-slate-600'
                  }`}
                >
                  Hueco
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleProMode('dictation')}
                  className={`min-h-10 rounded-md px-3 font-medium ${
                    proMode === 'dictation'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-400 light:text-slate-600'
                  }`}
                >
                  Dictado
                </button>
              </div>
            )}
          </div>

          <p className="mt-2 text-sm text-slate-200 sm:text-base light:text-slate-800">
            {card.situation_es}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => playAudio(card.audio_normal, 'normal')}
              className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
                playingTrack === 'normal'
                  ? 'bg-emerald-400 text-slate-950 ring-2 ring-emerald-300/60'
                  : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
              }`}
            >
              <Play className="h-4 w-4 fill-current" />
              Natural
              <kbd className="hidden rounded bg-slate-950/20 px-1.5 py-0.5 text-[10px] font-bold sm:inline">
                Space
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => playAudio(card.audio_slow, 'slow')}
              className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition ${
                playingTrack === 'slow'
                  ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                  : 'border-slate-700 text-slate-200 hover:bg-slate-800 light:border-slate-300 light:text-slate-700'
              }`}
            >
              <Turtle className="h-4 w-4" />
              Claro
              <kbd className="hidden rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400 sm:inline light:bg-slate-200 light:text-slate-600">
                ⇧Space
              </kbd>
            </button>

            {revealed && (
              <button
                type="button"
                onClick={() => playSlowToFast(card.audio_slow, card.audio_normal)}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                  playingTrack === 'unlock'
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 light:bg-amber-50 light:text-amber-800'
                }`}
              >
                <Volume2 className="h-4 w-4" />
                Lento → Rápido
              </button>
            )}

            <span className="ml-auto rounded-full bg-slate-800/90 px-2.5 py-1 text-xs text-slate-300 light:bg-slate-100 light:text-slate-600">
              {voiceMeta.name} · {voiceMeta.accent}
            </span>
          </div>

          {audioError && (
            <p className="mt-3 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-300 light:text-amber-800">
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
                <span className="hidden items-center gap-1 sm:inline-flex">
                  <Keyboard className="h-3.5 w-3.5" />
                  Teclas {classicRatings ? '1–4' : '1–3'}
                </span>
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
    </section>
  );
}
