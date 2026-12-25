import { useEffect, useMemo, useState } from 'react';
import { Play, Turtle, Volume2 } from 'lucide-react';
import { audioPlayer, type AudioProgressState } from '../engine/audioPlayer';

interface LiveAudioControlsProps {
  seedId: string;
  normalUrl: string;
  slowUrl: string;
  playingTrack: 'normal' | 'slow' | 'unlock' | null;
  voiceLabel: string;
  showSlowToFast?: boolean;
  showShortcuts?: boolean;
  onPlayNormal: () => void;
  onPlaySlow: () => void;
  onPlaySlowToFast?: () => void;
}

const BAR_COUNT = 22;

/**
 * Generates an organic, deterministic acoustic envelope seeded by card id
 * so every phrase has its own authentic speech contour.
 */
function buildWaveHeights(seedId: string): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seedId.length; i++) {
    hash ^= seedId.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  const bars: number[] = [];
  for (let i = 0; i < BAR_COUNT; i++) {
    hash = (hash * 1664525 + 1013904223) >>> 0;
    // Envelope tapers gracefully at sentence start & end like natural speech
    const pos = i / (BAR_COUNT - 1);
    const speechEnvelope = Math.sin(pos * Math.PI) * 0.55 + 0.45;
    const rand = (hash % 100) / 100;
    const pct = Math.round(Math.max(24, Math.min(98, (28 + rand * 72) * speechEnvelope)));
    bars.push(pct);
  }
  return bars;
}

export function LiveAudioControls({
  seedId,
  normalUrl,
  slowUrl,
  playingTrack,
  voiceLabel,
  showSlowToFast = false,
  showShortcuts = false,
  onPlayNormal,
  onPlaySlow,
  onPlaySlowToFast,
}: LiveAudioControlsProps) {
  const [progressState, setProgressState] = useState<AudioProgressState>({
    url: null,
    progress: 0,
    currentTime: 0,
    duration: 0,
    playing: false,
  });

  useEffect(() => {
    return audioPlayer.subscribeProgress(setProgressState);
  }, []);

  const bars = useMemo(() => buildWaveHeights(seedId), [seedId]);

  const isOurAudio =
    progressState.url === normalUrl || progressState.url === slowUrl;
  const isPlayingHere = Boolean(playingTrack) && isOurAudio && progressState.playing;
  const filledRatio = isOurAudio ? progressState.progress : 0;
  const isSlowMode =
    playingTrack === 'slow' || (playingTrack === 'unlock' && progressState.url === slowUrl);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={onPlayNormal}
          className={`btn-tactile inline-flex min-h-11 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition ${
            playingTrack === 'normal'
              ? 'bg-emerald-400 text-stone-950 ring-2 ring-emerald-300/70'
              : 'bg-emerald-500 text-stone-950 hover:bg-emerald-400'
          }`}
        >
          <Play className="h-4 w-4 fill-current" />
          Natural
          {showShortcuts && (
            <kbd className="hidden rounded bg-stone-950/15 px-1.5 py-0.5 text-[10px] font-bold sm:inline">
              Space
            </kbd>
          )}
        </button>

        <button
          type="button"
          onClick={onPlaySlow}
          className={`btn-tactile inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition ${
            playingTrack === 'slow'
              ? 'border-sky-400 bg-sky-500/20 text-sky-200 light:bg-sky-100 light:text-sky-900'
              : 'border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--ink-primary)] hover:border-sky-400/60'
          }`}
        >
          <Turtle className="h-4 w-4" />
          Claro
          {showShortcuts && (
            <kbd className="hidden rounded bg-black/15 px-1.5 py-0.5 text-[10px] opacity-75 sm:inline light:bg-stone-200 light:text-stone-700">
              ⇧Space
            </kbd>
          )}
        </button>

        {showSlowToFast && onPlaySlowToFast && (
          <button
            type="button"
            onClick={onPlaySlowToFast}
            className={`btn-tactile inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
              playingTrack === 'unlock'
                ? 'border-amber-400 bg-amber-500/20 text-amber-200 light:bg-amber-100 light:text-amber-950'
                : 'border-amber-500/40 bg-amber-500/12 text-amber-300 hover:bg-amber-500/20 light:bg-amber-50 light:text-amber-900'
            }`}
          >
            <Volume2 className="h-4 w-4" />
            Lento → rápido
          </button>
        )}

        <span className="ml-auto rounded-full border border-[var(--border-surface)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)]">
          {voiceLabel}
        </span>
      </div>

      {/* Live Studio Waveform Strip synced to audio.currentTime / audio.duration */}
      <button
        type="button"
        onClick={playingTrack === 'slow' ? onPlaySlow : onPlayNormal}
        aria-label="Reproducir audio y ver onda sonora"
        className="group flex h-11 w-full items-center gap-3 rounded-xl border border-[var(--border-surface)] bg-[var(--bg-subtle)] px-3.5 transition hover:border-emerald-500/45"
      >
        <span
          className={`flex h-2 w-2 shrink-0 rounded-full transition ${
            isPlayingHere
              ? isSlowMode
                ? 'bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.8)]'
                : 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]'
              : 'bg-[var(--ink-muted)] opacity-50'
          }`}
        />
        <div className="flex h-7 flex-1 items-center gap-[3px]" aria-hidden="true">
          {bars.map((heightPct, i) => {
            const barPos = (i + 0.5) / bars.length;
            const isFilled = filledRatio >= barPos;
            const isPlayhead =
              isPlayingHere && Math.abs(barPos - filledRatio) < 1.2 / bars.length;

            const activeColor = isSlowMode
              ? 'bg-sky-400 light:bg-sky-600'
              : 'bg-emerald-400 light:bg-emerald-600';
            const idleColor = 'bg-white/15 group-hover:bg-white/25 light:bg-stone-300 light:group-hover:bg-stone-400';

            return (
              <span
                key={i}
                className={`flex-1 rounded-full transition-colors duration-100 ${
                  isFilled || isPlayhead ? activeColor : idleColor
                } ${
                  isPlayhead
                    ? isSlowMode
                      ? 'animate-wave-slow'
                      : 'animate-wave-natural'
                    : ''
                }`}
                style={{
                  height: `${heightPct}%`,
                  animationDelay: `${(i % 5) * 70}ms`,
                }}
              />
            );
          })}
        </div>
        <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
          {isPlayingHere
            ? isSlowMode
              ? 'Claro'
              : 'Natural'
            : 'Toca para oír'}
        </span>
      </button>
    </div>
  );
}
