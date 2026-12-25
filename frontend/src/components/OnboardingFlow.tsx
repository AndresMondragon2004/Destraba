import { useState } from 'react';
import { ArrowLeft, ArrowRight, AudioWaveform, Headphones, Sparkles } from 'lucide-react';
import {
  COMFORT_TIER_META,
  TRACK_META,
  type ComfortTier,
  type LearningTrack,
} from '../types/content';

interface OnboardingFlowProps {
  onComplete: (track: LearningTrack, tier: ComfortTier) => Promise<void>;
  onTryChallenge: () => void;
}

const TRACK_ORDER: LearningTrack[] = ['foundations', 'everyday', 'tech_remote'];
const TIER_ORDER: ComfortTier[] = ['guided', 'assisted', 'pro'];

export function OnboardingFlow({ onComplete, onTryChallenge }: OnboardingFlowProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [selectedTrack, setSelectedTrack] = useState<LearningTrack>('foundations');
  const [saving, setSaving] = useState(false);

  const handleChooseTrack = (track: LearningTrack) => {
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

  return (
    <section className="mx-auto max-w-2xl space-y-6 py-4 sm:py-8">
      <div className="rounded-3xl border border-emerald-500/25 bg-gradient-to-b from-slate-900 to-slate-950 p-6 shadow-2xl sm:p-8 light:border-emerald-300 light:from-white light:to-slate-50">
        <div className="flex items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300 light:text-emerald-700">
            <AudioWaveform className="h-3.5 w-3.5" />
            <span>Destraba · Paso {step} de 2</span>
          </div>
          {step === 2 && (
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-slate-200 light:hover:text-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Cambiar objetivo
            </button>
          )}
        </div>

        {step === 1 ? (
          <div className="mt-5 space-y-5">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl light:text-slate-950">
                ¿Para qué quieres destrabar tu inglés hoy?
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-300 light:text-slate-600">
                5 minutos al día, 100% gratis, sin cuentas y funciona incluso sin internet. Puedes
                cambiar de ruta cuando quieras.
              </p>
            </div>

            <div className="grid gap-3">
              {TRACK_ORDER.map((track) => {
                const meta = TRACK_META[track];
                return (
                  <button
                    key={track}
                    type="button"
                    onClick={() => handleChooseTrack(track)}
                    className="group flex min-h-20 items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-950/70 p-4 text-left transition hover:border-emerald-500/60 hover:bg-emerald-500/10 light:border-slate-200 light:bg-white light:hover:border-emerald-400 light:hover:bg-emerald-50/70"
                  >
                    <div className="flex items-start gap-3.5">
                      <span className="mt-0.5 text-2xl" aria-hidden="true">
                        {meta.emoji}
                      </span>
                      <div>
                        <p className="text-base font-bold text-white group-hover:text-emerald-300 light:text-slate-950 light:group-hover:text-emerald-700">
                          {meta.label}
                        </p>
                        <p className="mt-0.5 text-xs leading-relaxed text-slate-400 light:text-slate-600">
                          {meta.subtitle}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="h-5 w-5 shrink-0 text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-emerald-400" />
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-4 text-xs text-slate-400 light:border-slate-200">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                Sin registro · tus datos viven en tu dispositivo
              </span>
              <button
                type="button"
                onClick={onTryChallenge}
                className="inline-flex items-center gap-1.5 font-semibold text-emerald-400 hover:text-emerald-300 light:text-emerald-700"
              >
                <Headphones className="h-3.5 w-3.5" />
                O prueba primero un Reto de 60s →
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            <div>
              <h2 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl light:text-slate-950">
                ¿Cómo sientes tu oído hoy?
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-300 light:text-slate-600">
                Ruta elegida: <strong className="text-emerald-300 light:text-emerald-700">{TRACK_META[selectedTrack].emoji} {TRACK_META[selectedTrack].label}</strong>. Elige con cuánta ayuda quieres empezar (lo puedes ajustar en cualquier tarjeta):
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
                    className="group flex min-h-20 items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-950/70 p-4 text-left transition hover:border-emerald-500/60 hover:bg-emerald-500/10 disabled:opacity-60 light:border-slate-200 light:bg-white light:hover:border-emerald-400 light:hover:bg-emerald-50/70"
                  >
                    <div className="flex items-start gap-3.5">
                      <span className="mt-0.5 text-2xl" aria-hidden="true">
                        {meta.emoji}
                      </span>
                      <div>
                        <p className="text-base font-bold text-white group-hover:text-emerald-300 light:text-slate-950 light:group-hover:text-emerald-700">
                          {meta.label}
                        </p>
                        <p className="mt-0.5 text-xs leading-relaxed text-slate-400 light:text-slate-600">
                          {meta.description}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="h-5 w-5 shrink-0 text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-emerald-400" />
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
