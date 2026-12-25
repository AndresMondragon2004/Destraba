import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Copy,
  Download,
  Headphones,
  Play,
  RotateCcw,
  Share2,
  Sparkles,
  Turtle,
  XCircle,
} from 'lucide-react';
import { audioPlayer } from '../engine/audioPlayer';
import { buildChoiceOptions, evaluateCloze, type ClozeResult } from '../engine/diff';
import {
  buildDiagnosticSummary,
  type DiagnosticAnswerRecord,
  type DiagnosticSummary,
} from '../engine/weakness';
import {
  TRAP_CATEGORY_LABELS,
  VOICE_LABELS,
  type CadencePack,
  type ChallengeSlug,
} from '../types/content';
import { GlossaryPopover, GlossaryText, useGlossaryPopover } from './GlossaryText';
import { renderDiagnosticSharePng } from './ShareCardCanvas';

interface ChallengeEntry {
  slug: ChallengeSlug;
  pack: CadencePack;
  badgeEs: string;
  hookEs: string;
}

interface DiagnosticQuizProps {
  challenges: ChallengeEntry[];
  initialSlug?: ChallengeSlug | null;
  savedResults: Record<string, DiagnosticSummary>;
  onComplete: (summary: DiagnosticSummary) => Promise<void>;
  onStartDaily: () => void;
  onGoHome: () => void;
}

export function DiagnosticQuiz({
  challenges,
  initialSlug = null,
  savedResults,
  onComplete,
  onStartDaily,
  onGoHome,
}: DiagnosticQuizProps) {
  const [selectedSlug, setSelectedSlug] = useState<ChallengeSlug | null>(initialSlug);
  const [phase, setPhase] = useState<'hub' | 'intro' | 'quiz' | 'result'>(
    initialSlug ? 'intro' : 'hub',
  );
  const [index, setIndex] = useState(0);
  const [input, setInput] = useState('');
  const [useChoices, setUseChoices] = useState(false);
  const [checked, setChecked] = useState<ClozeResult | null>(null);
  const [answers, setAnswers] = useState<DiagnosticAnswerRecord[]>([]);
  const [summary, setSummary] = useState<DiagnosticSummary | null>(null);
  const [playingTrack, setPlayingTrack] = useState<'normal' | 'slow' | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pngBusy, setPngBusy] = useState(false);

  const playSeqRef = useRef(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const { activeTerm, setActiveTerm } = useGlossaryPopover();

  const activeChallenge = challenges.find((c) => c.slug === selectedSlug) ?? challenges[0] ?? null;
  const activePack = activeChallenge?.pack ?? null;
  const card = activePack?.cards[index];

  useEffect(() => {
    if (initialSlug && challenges.some((c) => c.slug === initialSlug)) {
      setSelectedSlug(initialSlug);
      setPhase('intro');
    }
  }, [initialSlug, challenges]);

  useEffect(() => {
    return () => {
      playSeqRef.current++;
      audioPlayer.stop();
    };
  }, []);

  const playTrack = async (url: string, kind: 'normal' | 'slow') => {
    const seq = ++playSeqRef.current;
    setAudioError(null);
    setPlayingTrack(kind);
    try {
      await audioPlayer.play(url);
    } catch {
      if (seq === playSeqRef.current) {
        setAudioError(
          !navigator.onLine
            ? 'Sin conexión y este audio no está guardado offline todavía.'
            : 'Toca el botón de audio para reproducir la frase.',
        );
      }
    } finally {
      if (seq === playSeqRef.current) {
        setPlayingTrack(null);
      }
    }
  };

  useEffect(() => {
    if (phase === 'quiz' && card) {
      setActiveTerm(null);
      setAudioError(null);
      if (!useChoices) {
        setTimeout(() => inputRef.current?.focus(), 50);
      }
      void playTrack(card.audio_normal, 'normal');
      if (activePack) {
        const nextCard = activePack.cards[index + 1];
        if (nextCard) {
          void audioPlayer.preload([nextCard.audio_normal, nextCard.audio_slow]);
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, index, selectedSlug]);

  // Press Enter to advance after checking answer
  useEffect(() => {
    if (phase !== 'quiz' || !checked) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        void handleNext();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, checked, index, answers]);

  const openChallenge = (slug: ChallengeSlug, directStart = false) => {
    setSelectedSlug(slug);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('reto', slug);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore history errors
    }

    setAnswers([]);
    setIndex(0);
    setInput('');
    setChecked(null);
    setUseChoices(false);
    setPhase(directStart ? 'quiz' : 'intro');
  };

  const handleStartQuiz = () => {
    setAnswers([]);
    setIndex(0);
    setInput('');
    setChecked(null);
    setPhase('quiz');
  };

  const evaluateAndSet = (value: string, fromChoice = false) => {
    if (!card || checked) return;
    const res = evaluateCloze(value, card.accepted_answers, {
      distractors: card.distractors,
      allowNearMiss: !fromChoice,
    });
    setChecked(res);
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    evaluateAndSet(input, false);
  };

  const handleRevealSkip = () => {
    if (!card || checked) return;
    setChecked({
      status: 'wrong',
      isCorrect: false,
      isNearMiss: false,
      matchedAnswer: null,
      normalizedInput: '',
      expectedCanonical: card.cloze_answer,
    });
  };

  const handleNext = async () => {
    if (!card || !checked || !activeChallenge || !activePack) return;
    const nextAnswers: DiagnosticAnswerRecord[] = [
      ...answers,
      {
        cardId: card.id,
        trapCategory: card.trap_category,
        isCorrect: checked.isCorrect,
        isNearMiss: checked.isNearMiss,
      },
    ];
    setAnswers(nextAnswers);

    if (index + 1 < activePack.cards.length) {
      setIndex(index + 1);
      setInput('');
      setChecked(null);
    } else {
      playSeqRef.current++;
      audioPlayer.stop();
      const result = buildDiagnosticSummary(nextAnswers, new Date(), {
        challengeSlug: activeChallenge.slug,
        challengeTitleEs: activeChallenge.pack.title_es,
      });
      setSummary(result);
      setPhase('result');
      await onComplete(result);
    }
  };

  const getShareUrl = (slug: ChallengeSlug) =>
    `${window.location.origin}/?reto=${slug}`;

  const handleShareText = async () => {
    if (!summary) return;
    const shareUrl = getShareUrl(summary.challengeSlug);
    const fullText = `${summary.shareText}\n${shareUrl}`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: `Destraba — ${summary.challengeTitleEs}`,
          text: fullText,
        });
        return;
      } catch {
        // Fall through to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleDownloadPng = async () => {
    if (!summary || pngBusy) return;
    setPngBusy(true);
    try {
      const shareUrl = getShareUrl(summary.challengeSlug);
      const blob = await renderDiagnosticSharePng(summary, shareUrl);
      if (!blob) return;

      const file = new File([blob], `destraba-reto-${summary.challengeSlug}.png`, {
        type: 'image/png',
      });
      if (navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
        try {
          await navigator.share({
            title: `Destraba — ${summary.challengeTitleEs}`,
            text: summary.shareText,
            files: [file],
          });
          return;
        } catch {
          // Fall back to direct PNG download
        }
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `destraba-reto-${summary.challengeSlug}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } finally {
      setPngBusy(false);
    }
  };

  // --- HUB OF 3 VIRAL 60-SECOND CHALLENGES ---
  if (phase === 'hub') {
    return (
      <section className="mx-auto max-w-3xl space-y-5 py-2">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300 light:bg-emerald-50 light:text-emerald-700">
            <Headphones className="h-3.5 w-3.5" />
            Retos virales de 60 segundos · Sin registro
          </span>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-white sm:text-3xl light:text-slate-950">
            Pon a prueba tu oído en 5 frases reales
          </h1>
          <p className="mt-1 text-sm text-slate-400 light:text-slate-600">
            Elige un reto, descubre tu Arquetipo de Oído y comparte tu tarjeta en redes o con tus
            amigos.
          </p>
        </div>

        <div className="grid gap-4">
          {challenges.map((ch) => {
            const prev = savedResults[ch.slug];
            return (
              <div
                key={ch.slug}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/80 p-5 sm:flex-row sm:items-center light:border-slate-200 light:bg-white"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-semibold text-emerald-300 light:bg-emerald-100 light:text-emerald-800">
                      {ch.badgeEs}
                    </span>
                    <span className="font-mono text-slate-400">
                      {ch.pack.cefr_range[0]}–{ch.pack.cefr_range[1]} · 5 frases
                    </span>
                    {prev && (
                      <span className="rounded-full bg-slate-800 px-2.5 py-0.5 font-medium text-slate-200 light:bg-slate-100 light:text-slate-700">
                        {prev.emojiStrip} {prev.score}/{prev.total}
                      </span>
                    )}
                  </div>
                  <h2 className="text-lg font-bold text-white light:text-slate-950">{ch.hookEs}</h2>
                  <p className="text-xs text-slate-400 light:text-slate-600">
                    {ch.pack.description_es}
                  </p>
                </div>

                <div className="flex shrink-0 flex-row gap-2 sm:flex-col">
                  <button
                    type="button"
                    onClick={() => openChallenge(ch.slug, true)}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
                  >
                    {prev ? 'Repetir reto' : 'Empezar (60s)'}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  {prev && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSlug(ch.slug);
                        setSummary(prev);
                        setPhase('result');
                      }}
                      className="min-h-10 rounded-xl border border-slate-700 px-3 text-xs font-medium text-slate-300 hover:bg-slate-800 light:border-slate-300 light:text-slate-700"
                    >
                      Ver mi tarjeta
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  // --- INTRO SCREEN (for deep links /?reto=...) ---
  if (phase === 'intro' && activeChallenge) {
    return (
      <section className="mx-auto max-w-2xl space-y-5 py-4">
        <button
          type="button"
          onClick={() => setPhase('hub')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-200 light:hover:text-slate-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Ver los 3 retos
        </button>

        <div className="rounded-3xl border border-emerald-500/30 bg-gradient-to-b from-slate-900 to-slate-950 p-6 shadow-xl sm:p-8 light:border-emerald-300 light:from-white light:to-slate-50">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300 light:text-emerald-700">
            <Headphones className="h-3.5 w-3.5" />
            <span>{activeChallenge.badgeEs} · 60 segundos · Sin registro</span>
          </div>

          <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl light:text-slate-950">
            {activeChallenge.hookEs}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base light:text-slate-600">
            {activeChallenge.pack.description_es}
          </p>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={handleStartQuiz}
              className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-base font-semibold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400"
            >
              Empezar reto de 60s
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onGoHome}
              className="inline-flex min-h-12 items-center justify-center rounded-xl border border-slate-700 px-5 py-3 text-sm font-medium text-slate-300 transition hover:bg-slate-800 light:border-slate-300 light:text-slate-700"
            >
              Ir a mi entrenamiento
            </button>
          </div>
        </div>
      </section>
    );
  }

  // --- RESULT & SHAREABLE CARD ---
  if (phase === 'result' && summary) {
    return (
      <section className="mx-auto max-w-2xl space-y-5 py-4">
        <div className="rounded-3xl border border-emerald-500/30 bg-slate-900/90 p-6 shadow-xl sm:p-8 light:border-emerald-300 light:bg-white">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold tracking-wider text-emerald-400 uppercase light:text-emerald-700">
                {summary.challengeTitleEs}
              </p>
              <div className="mt-2 flex items-center gap-2 text-2xl">{summary.emojiStrip}</div>
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-300 light:bg-amber-100 light:text-amber-800">
                <Sparkles className="h-3.5 w-3.5" />
                Arquetipo: {summary.archetypeTitleEs}
              </p>
              <h2 className="mt-2 text-xl font-bold text-white sm:text-2xl light:text-slate-950">
                {summary.headlineEs}
              </h2>
            </div>
            <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl bg-emerald-500/15 ring-1 ring-emerald-500/40">
              <span className="text-2xl font-extrabold text-emerald-300 light:text-emerald-700">
                {summary.score}/{summary.total}
              </span>
            </div>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-slate-300 light:text-slate-600">
            {summary.diagnosisEs}
          </p>

          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            {summary.answers.map((ans) => {
              const meta = TRAP_CATEGORY_LABELS[ans.trapCategory];
              return (
                <div
                  key={ans.cardId}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-sm ${
                    ans.isCorrect
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200 light:bg-emerald-50 light:text-emerald-900'
                      : ans.isNearMiss
                        ? 'border-amber-500/30 bg-amber-500/10 text-amber-200 light:bg-amber-50 light:text-amber-900'
                        : 'border-rose-500/30 bg-rose-500/10 text-rose-200 light:bg-rose-50 light:text-rose-900'
                  }`}
                >
                  <span className="font-medium">{meta.label}</span>
                  {ans.isCorrect ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  ) : ans.isNearMiss ? (
                    <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={onStartDaily}
              className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-semibold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400"
            >
              Empezar mis 5 min de hoy
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={pngBusy}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-amber-500/15 px-4 py-3 text-sm font-semibold text-amber-300 ring-1 ring-amber-500/40 transition hover:bg-amber-500/25 disabled:opacity-50 light:bg-amber-50 light:text-amber-800"
            >
              <Download className="h-4 w-4" />
              {pngBusy ? 'Generando...' : 'Tarjeta PNG'}
            </button>

            <button
              type="button"
              onClick={handleShareText}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-slate-700 px-4 py-3 text-sm font-medium text-slate-200 transition hover:bg-slate-800 light:border-slate-300 light:text-slate-700"
            >
              {copied ? (
                <>
                  <Copy className="h-4 w-4 text-emerald-400" />
                  ¡Copiado!
                </>
              ) : (
                <>
                  <Share2 className="h-4 w-4" />
                  Compartir
                </>
              )}
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <button
              type="button"
              onClick={handleStartQuiz}
              className="inline-flex items-center gap-1 hover:text-slate-200 light:hover:text-slate-900"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Repetir este reto
            </button>
            <button
              type="button"
              onClick={() => setPhase('hub')}
              className="hover:text-slate-200 light:hover:text-slate-900"
            >
              Probar los otros retos →
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (!card || !activePack) return null;

  const [beforeBlank = '', afterBlank = ''] = card.cloze_prompt.split('___');
  const wordHintCount = card.cloze_answer.trim().split(/\s+/).length;
  const voiceMeta = VOICE_LABELS[card.voice_id];
  const choices = buildChoiceOptions(card, activePack.cards);

  return (
    <section className="mx-auto max-w-2xl space-y-5 py-3">
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-medium text-slate-400">
          <button
            type="button"
            onClick={() => {
              playSeqRef.current++;
              audioPlayer.stop();
              setPhase('hub');
            }}
            className="inline-flex items-center gap-1 hover:text-slate-200 light:hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Frase {index + 1} de {activePack.cards.length}
          </button>
          <span>{TRAP_CATEGORY_LABELS[card.trap_category].shortLabel}</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800 light:bg-slate-200">
          <div
            className="h-full rounded-full bg-emerald-400 transition-all duration-300"
            style={{
              width: `${((index + (checked ? 1 : 0)) / activePack.cards.length) * 100}%`,
            }}
          />
        </div>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 shadow-xl sm:p-6 light:border-slate-200 light:bg-white">
        <p className="text-xs font-medium text-slate-400 light:text-slate-600">{card.situation_es}</p>

        {/* Clean Natural / Claro audio buttons */}
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => playTrack(card.audio_normal, 'normal')}
            className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition ${
              playingTrack === 'normal'
                ? 'bg-emerald-400 text-slate-950 ring-2 ring-emerald-300/60'
                : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
            }`}
          >
            <Play className="h-4 w-4 fill-current" />
            Natural
          </button>

          <button
            type="button"
            onClick={() => playTrack(card.audio_slow, 'slow')}
            className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition ${
              playingTrack === 'slow'
                ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                : 'border-slate-700 text-slate-200 hover:bg-slate-800 light:border-slate-300 light:text-slate-700'
            }`}
          >
            <Turtle className="h-4 w-4" />
            Claro
          </button>

          <span className="ml-auto rounded-full bg-slate-800 px-2.5 py-1 text-xs text-slate-300 light:bg-slate-100 light:text-slate-600">
            {voiceMeta.name} · {voiceMeta.accent}
          </span>
        </div>

        {audioError && (
          <p className="mt-3 rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-300 light:text-amber-800">
            {audioError}
          </p>
        )}

        {/* Sentence with tappable inline Glossary */}
        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-lg leading-relaxed text-slate-100 light:border-slate-200 light:bg-slate-50 light:text-slate-900">
            <GlossaryText text={beforeBlank} glossary={card.glossary} onTermSelect={setActiveTerm} />
            <span className="mx-1 inline-block rounded-md border-b-2 border-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 font-semibold text-emerald-300 light:text-emerald-700">
              {checked
                ? card.cloze_answer
                : input || `(${wordHintCount} ${wordHintCount === 1 ? 'palabra' : 'palabras'})`}
            </span>
            <GlossaryText text={afterBlank} glossary={card.glossary} onTermSelect={setActiveTerm} />
          </div>

          <GlossaryPopover item={activeTerm} onClose={() => setActiveTerm(null)} />

          {!checked ? (
            useChoices ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  {choices.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        setInput(opt);
                        evaluateAndSet(opt, true);
                      }}
                      className="min-h-12 rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 text-sm font-semibold text-slate-100 transition hover:border-emerald-400 hover:bg-emerald-500/10 light:border-slate-300 light:bg-white light:text-slate-900"
                    >
                      {opt}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setUseChoices(false)}
                  className="text-xs text-slate-400 hover:text-slate-200"
                >
                  Prefiero escribir mi respuesta
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex flex-col gap-2.5 sm:flex-row">
                  <input
                    ref={inputRef}
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder={`Escribe ${wordHintCount === 1 ? 'la palabra' : `las ${wordHintCount} palabras`} que escuchaste...`}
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
                  <button
                    type="button"
                    onClick={handleRevealSkip}
                    className="min-h-12 rounded-xl border border-slate-700 px-4 text-sm text-slate-300 hover:bg-slate-800 light:border-slate-300 light:text-slate-600"
                  >
                    No la sé
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setUseChoices(true)}
                  className="text-xs font-medium text-emerald-400 hover:text-emerald-300 light:text-emerald-700"
                >
                  ¿Muy difícil? Mostrar opciones
                </button>
              </div>
            )
          ) : (
            <div className="space-y-3">
              <div
                className={`rounded-xl border p-4 ${
                  checked.status === 'exact'
                    ? 'border-emerald-500/40 bg-emerald-500/10 light:bg-emerald-50'
                    : checked.status === 'near_miss'
                      ? 'border-amber-500/40 bg-amber-500/10 light:bg-amber-50'
                      : 'border-rose-500/40 bg-rose-500/10 light:bg-rose-50'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold">
                  {checked.status === 'exact' ? (
                    <>
                      <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                      <span className="text-emerald-300 light:text-emerald-800">¡Exacto!</span>
                    </>
                  ) : checked.status === 'near_miss' ? (
                    <>
                      <AlertCircle className="h-5 w-5 text-amber-400" />
                      <span className="text-amber-200 light:text-amber-900">
                        {checked.feedbackHintEs ?? '¡Casi!'} Se escribe: “{card.cloze_answer}”
                      </span>
                    </>
                  ) : (
                    <>
                      <XCircle className="h-5 w-5 text-rose-400" />
                      <span className="text-rose-300 light:text-rose-800">
                        Respuesta real: “{card.cloze_answer}”
                      </span>
                    </>
                  )}
                </div>
                <p className="mt-2 text-sm text-slate-200 light:text-slate-800">
                  <strong className="text-amber-300 light:text-amber-700">Clave ES→EN:</strong>{' '}
                  {card.micro_rule_es}
                </p>
                <p className="mt-1 text-xs text-slate-400 light:text-slate-600">
                  ES: {card.translation_es}
                </p>
              </div>

              <button
                type="button"
                onClick={handleNext}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 font-semibold text-slate-950 transition hover:bg-emerald-400"
              >
                {index + 1 < activePack.cards.length
                  ? 'Siguiente frase (Enter)'
                  : 'Ver mi resultado y tarjeta'}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </form>
      </div>
    </section>
  );
}
