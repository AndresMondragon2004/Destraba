import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Headphones, Play, Sparkles, Turtle } from 'lucide-react';
import { audioPlayer, type AudioProgressState } from '../engine/audioPlayer';
import {
  COMFORT_TIER_META,
  TRACK_META,
  type ComfortTier,
  type LearningTrack,
} from '../types/content';
import { DestrabaLogoMark, TierIllustration, TrackIllustration } from './DestrabaIcons';

interface OnboardingFlowProps {
  onComplete: (track: LearningTrack, tier: ComfortTier) => Promise<void>;
  onTryChallenge: () => void;
}

const TRACK_ORDER: LearningTrack[] = ['foundations', 'everyday', 'tech_remote'];
const TIER_ORDER: ComfortTier[] = ['guided', 'assisted', 'pro'];

const TRACK_ACCENT_STYLES: Record<LearningTrack, string> = {
  foundations:
    'hover:border-amber-400/65 hover:bg-amber-500/8 light:hover:border-amber-400 light:hover:bg-amber-50/70',
  everyday:
    'hover:border-sky-400/65 hover:bg-sky-500/8 light:hover:border-sky-400 light:hover:bg-sky-50/70',
  tech_remote:
    'hover:border-emerald-400/65 hover:bg-emerald-500/8 light:hover:border-emerald-400 light:hover:bg-emerald-50/70',
};

// Reuses existing everyday audio (do-001) — zero tech jargon, zero extra audio files
const SAMPLE_NORMAL_URL = '/audio/diagnostic-oido/do-001_normal.mp3';
const SAMPLE_SLOW_URL = '/audio/diagnostic-oido/do-001_slow.mp3';
const SAMPLE_BARS = [38, 66, 84, 52, 92, 74, 46, 88, 96, 62, 78, 54, 82, 42];

export function OnboardingFlow({ onComplete, onTryChallenge }: OnboardingFlowProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [selectedTrack, setSelectedTrack] = useState<LearningTrack>('foundations');
  const [saving, setSaving] = useState(false);

  // 3-second real audio hook state
  const [sampleTrack, setSampleTrack] = useState<'normal' | 'slow' | null>(null);
  const [sampleHeard, setSampleHeard] = useState(false);
  const [progressState, setProgressState] = useState<AudioProgressState>({
    url: null,
    progress: 0,
    currentTime: 0,
    duration: 0,
    playing: false,
  });
  const playSeqRef = useRef(0);

  useEffect(() => {
    const unsub = audioPlayer.subscribeProgress(setProgressState);
    return () => {
      unsub();
      playSeqRef.current++;
      audioPlayer.stop();
    };
  }, []);

  const handlePlaySample = async (mode: 'normal' | 'slow') => {
    const seq = ++playSeqRef.current;
    setSampleTrack(mode);
    setSampleHeard(true);
    try {
      await audioPlayer.play(mode === 'normal' ? SAMPLE_NORMAL_URL : SAMPLE_SLOW_URL);
    } catch {
      // Ignore autoplay/offline error cleanly
    } finally {
      if (seq === playSeqRef.current) {
        setSampleTrack(null);
      }
    }
  };

  const handleChooseTrack = (track: LearningTrack) => {
    playSeqRef.current++;
    audioPlayer.stop();
    setSampleTrack(null);
    setSelectedTrack(track);
    setStep(2);
  };

  const handleChooseTier = async (tier: ComfortTier) => {
    if (saving) return;
    setSaving(true);
    try {
      await onComplete(selectedTrack, tier);
    } finally {
      setSaving(false);
    }
  };

  const isSampleActive =
    progressState.playing &&
    (progressState.url === SAMPLE_NORMAL_URL || progressState.url === SAMPLE_SLOW_URL);
  const sampleRatio =
    progressState.url === SAMPLE_NORMAL_URL || progressState.url === SAMPLE_SLOW_URL
      ? progressState.progress
      : 0;

  return (
    <section className="mx-auto max-w-2xl space-y-6 py-4 sm:py-8">
      <div className="surface-card animate-card-enter rounded-3xl p-6 sm:p-8">
        <div className="flex items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/12 px-3 py-1 text-xs font-semibold text-emerald-300 light:border-emerald-300 light:bg-emerald-50 light:text-emerald-800">
            <DestrabaLogoMark className="h-3.5 w-3.5" />
            <span>Destraba · Paso {step} de 2</span>
          </div>
          {step === 2 && (
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Cambiar objetivo
            </button>
          )}
        </div>

        {step === 1 ? (
          <div key="step-1" className="animate-card-enter mt-5 space-y-5">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-[var(--ink-primary)] sm:text-3xl">
                ¿Para qué quieres destrabar tu inglés hoy?
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
                5 minutos al día, 100% gratis, sin cuentas y funciona incluso sin internet. Puedes
                cambiar de ruta cuando quieras.
              </p>
            </div>

            {/* 3-second real-world audio hook (everyday English, zero jargon) */}
            <div className="surface-subtle rounded-2xl p-3.5 sm:p-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handlePlaySample('normal')}
                  className={`btn-tactile inline-flex min-h-10 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold ${
                    sampleTrack === 'normal'
                      ? 'bg-emerald-400 text-stone-950'
                      : 'bg-emerald-500 text-stone-950 hover:bg-emerald-400'
                  }`}
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Escucha 1 frase real de prueba (3 s)
                </button>

                {sampleHeard && (
                  <button
                    type="button"
                    onClick={() => void handlePlaySample('slow')}
                    className={`btn-tactile inline-flex min-h-10 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
                      sampleTrack === 'slow'
                        ? 'border-sky-400 bg-sky-500/20 text-sky-200 light:bg-sky-100 light:text-sky-900'
                        : 'border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--ink-primary)]'
                    }`}
                  >
                    <Turtle className="h-3.5 w-3.5" />
                    Escuchar claro
                  </button>
                )}

                <div className="ml-auto flex h-6 w-24 items-center gap-[2px]" aria-hidden="true">
                  {SAMPLE_BARS.map((h, i) => {
                    const filled = sampleRatio >= (i + 0.5) / SAMPLE_BARS.length;
                    return (
                      <span
                        key={i}
                        className={`flex-1 rounded-full transition-colors ${
                          filled
                            ? sampleTrack === 'slow'
                              ? 'bg-sky-400 light:bg-sky-600'
                              : 'bg-emerald-400 light:bg-emerald-600'
                            : 'bg-white/15 light:bg-stone-300'
                        } ${isSampleActive ? 'animate-wave-natural' : ''}`}
                        style={{ height: `${h}%`, animationDelay: `${(i % 4) * 75}ms` }}
                      />
                    );
                  })}
                </div>
              </div>

              {sampleHeard && (
                <div className="animate-card-enter mt-3 border-t border-[var(--border-surface)] pt-2.5 text-xs">
                  <p className="font-medium text-[var(--ink-primary)]">
                    “<span className="font-semibold text-amber-300 light:text-amber-800">What are you going to</span> grab for dinner tonight?”
                  </p>
                  <p className="mt-0.5 text-[var(--ink-secondary)]">
                    Al oído suena <span className="font-mono font-semibold text-emerald-300 light:text-emerald-800">wa-da-ya go-na</span> — justo eso entrenamos aquí.
                  </p>
                </div>
              )}
            </div>

            <div className="grid gap-3">
              {TRACK_ORDER.map((track) => {
                const meta = TRACK_META[track];
                return (
                  <button
                    key={track}
                    type="button"
                    onClick={() => handleChooseTrack(track)}
                    className={`btn-tactile group flex min-h-20 items-center justify-between gap-4 rounded-2xl border border-[var(--border-surface)] bg-[var(--bg-surface)] p-4 text-left ${TRACK_ACCENT_STYLES[track]}`}
                  >
                    <div className="flex items-center gap-3.5">
                      <TrackIllustration track={track} className="h-12 w-12 shrink-0" />
                      <div>
                        <p className="font-display text-base font-bold text-[var(--ink-primary)]">
                          {meta.label}
                        </p>
                        <p className="mt-0.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                          {meta.subtitle}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="h-5 w-5 shrink-0 text-[var(--ink-muted)] transition duration-150 group-hover:translate-x-1 group-hover:text-emerald-400 light:group-hover:text-emerald-700" />
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-surface)] pt-4 text-xs text-[var(--ink-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-emerald-400 light:text-emerald-700" />
                Sin registro · tus datos viven en tu dispositivo
              </span>
              <button
                type="button"
                onClick={onTryChallenge}
                className="inline-flex items-center gap-1.5 font-semibold text-emerald-400 hover:text-emerald-300 light:text-emerald-800 light:hover:text-emerald-700"
              >
                <Headphones className="h-3.5 w-3.5" />
                O prueba primero un reto de 60s →
              </button>
            </div>
          </div>
        ) : (
          <div key="step-2" className="animate-card-enter mt-5 space-y-5">
            <div>
              <h2 className="text-2xl font-extrabold tracking-tight text-[var(--ink-primary)] sm:text-3xl">
                ¿Cómo sientes tu oído hoy?
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
                Ruta elegida:{' '}
                <strong className="text-emerald-300 light:text-emerald-800">
                  {TRACK_META[selectedTrack].label}
                </strong>
                . Elige con cuánta ayuda quieres empezar (lo puedes ajustar en cualquier tarjeta):
              </p>
            </div>

            <div className="grid gap-3">
              {TIER_ORDER.map((tier) => {
                const meta = COMFORT_TIER_META[tier];
                return (
                  <button
                    key={tier}
                    type="button"
                    disabled={saving}
                    onClick={() => handleChooseTier(tier)}
                    className="btn-tactile group flex min-h-20 items-center justify-between gap-4 rounded-2xl border border-[var(--border-surface)] bg-[var(--bg-surface)] p-4 text-left hover:border-emerald-400/60 hover:bg-emerald-500/8 disabled:opacity-60 light:hover:border-emerald-400 light:hover:bg-emerald-50/70"
                  >
                    <div className="flex items-center gap-3.5">
                      <TierIllustration tier={tier} className="h-12 w-12 shrink-0" />
                      <div>
                        <p className="font-display text-base font-bold text-[var(--ink-primary)]">
                          {meta.label}
                        </p>
                        <p className="mt-0.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                          {meta.description}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="h-5 w-5 shrink-0 text-[var(--ink-muted)] transition duration-150 group-hover:translate-x-1 group-hover:text-emerald-400 light:group-hover:text-emerald-700" />
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
