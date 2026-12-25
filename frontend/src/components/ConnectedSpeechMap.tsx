import { useState } from 'react';
import { AudioLines } from 'lucide-react';
import {
  PHENOMENON_LABELS,
  type ConnectedSpeechFeature,
  type ConnectedSpeechPhenomenon,
} from '../types/content';

interface ConnectedSpeechMapProps {
  text: string;
  features: readonly ConnectedSpeechFeature[];
  showTechnicalLabels?: boolean;
}

const PHENOMENON_STYLE: Record<
  ConnectedSpeechPhenomenon,
  { badge: string; slur: string; hintText: string }
> = {
  weak_form: {
    badge: 'bg-sky-500/15 text-sky-300 border-sky-500/35 light:text-sky-800 light:bg-sky-100 light:border-sky-300',
    slur: 'stroke-sky-400 light:stroke-sky-600',
    hintText: 'text-sky-300 light:text-sky-800',
  },
  linking: {
    badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35 light:text-emerald-900 light:bg-emerald-100 light:border-emerald-300',
    slur: 'stroke-emerald-400 light:stroke-emerald-600',
    hintText: 'text-emerald-300 light:text-emerald-800',
  },
  reduction: {
    badge: 'bg-amber-500/15 text-amber-300 border-amber-500/35 light:text-amber-900 light:bg-amber-100 light:border-amber-300',
    slur: 'stroke-amber-400 light:stroke-amber-600',
    hintText: 'text-amber-300 light:text-amber-900',
  },
  elision: {
    badge: 'bg-rose-500/15 text-rose-300 border-rose-500/35 light:text-rose-900 light:bg-rose-100 light:border-rose-300',
    slur: 'stroke-rose-400 light:stroke-rose-600',
    hintText: 'text-rose-300 light:text-rose-800',
  },
  assimilation: {
    badge: 'bg-violet-500/15 text-violet-300 border-violet-500/35 light:text-violet-900 light:bg-violet-100 light:border-violet-300',
    slur: 'stroke-violet-400 light:stroke-violet-600',
    hintText: 'text-violet-300 light:text-violet-800',
  },
  flap_t: {
    badge: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35 light:text-cyan-900 light:bg-cyan-100 light:border-cyan-300',
    slur: 'stroke-cyan-400 light:stroke-cyan-600',
    hintText: 'text-cyan-300 light:text-cyan-800',
  },
  contraction: {
    badge: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/35 light:text-fuchsia-900 light:bg-fuchsia-100 light:border-fuchsia-300',
    slur: 'stroke-fuchsia-400 light:stroke-fuchsia-600',
    hintText: 'text-fuchsia-300 light:text-fuchsia-800',
  },
};

interface TextSegment {
  text: string;
  featureIndex: number | null;
}

function buildHighlightedSegments(
  text: string,
  features: readonly ConnectedSpeechFeature[],
): TextSegment[] {
  const lower = text.toLowerCase();
  const spans: Array<{ start: number; end: number; featureIndex: number }> = [];

  features.forEach((feat, idx) => {
    const pos = lower.indexOf(feat.written.toLowerCase());
    if (pos !== -1) {
      spans.push({ start: pos, end: pos + feat.written.length, featureIndex: idx });
    }
  });

  spans.sort((a, b) => a.start - b.start);

  const nonOverlapping: typeof spans = [];
  let cursor = 0;
  for (const span of spans) {
    if (span.start >= cursor) {
      nonOverlapping.push(span);
      cursor = span.end;
    }
  }

  const segments: TextSegment[] = [];
  let pos = 0;
  for (const span of nonOverlapping) {
    if (span.start > pos) {
      segments.push({ text: text.slice(pos, span.start), featureIndex: null });
    }
    segments.push({ text: text.slice(span.start, span.end), featureIndex: span.featureIndex });
    pos = span.end;
  }
  if (pos < text.length) {
    segments.push({ text: text.slice(pos), featureIndex: null });
  }

  return segments;
}

/**
 * Extracts the short phonetic cue before any parenthetical note, e.g.
 * "wa-da-ya (tres palabras...)" -> "wa-da-ya"
 */
function shortPronunciation(spokenHint: string): string {
  const clean = spokenHint.split('(')[0]?.trim() ?? spokenHint;
  return clean.length <= 22 ? clean : `${clean.slice(0, 20)}…`;
}

export function ConnectedSpeechMap({
  text,
  features,
  showTechnicalLabels = false,
}: ConnectedSpeechMapProps) {
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const segments = buildHighlightedSegments(text, features);

  return (
    <div className="surface-subtle rounded-2xl p-4 sm:p-5">
      <div className="mb-3 flex items-center gap-2 text-xs font-semibold tracking-wide text-amber-400 uppercase light:text-amber-800">
        <AudioLines className="h-4 w-4" />
        <span>Cómo suena realmente al oído</span>
      </div>

      {/* Sentence with Musical SVG Slurs/Ligatures + Pronunciation underneath */}
      <div className="mb-4 flex flex-wrap items-baseline gap-y-3 text-lg leading-snug font-medium text-[var(--ink-primary)]">
        {segments.map((seg, i) => {
          if (seg.featureIndex === null) {
            return (
              <span key={i} className="whitespace-pre-wrap">
                {seg.text}
              </span>
            );
          }
          const feat = features[seg.featureIndex]!;
          const style = PHENOMENON_STYLE[feat.phenomenon];
          const isSelected = selectedIdx === seg.featureIndex;
          const shortSound = shortPronunciation(feat.spoken_hint);

          return (
            <button
              key={i}
              type="button"
              onClick={() => setSelectedIdx(seg.featureIndex!)}
              className={`group mx-0.5 inline-flex flex-col items-center rounded-lg px-1.5 pt-0.5 pb-1 align-baseline transition duration-150 ${
                isSelected
                  ? 'bg-amber-500/12 ring-1 ring-amber-400/60 light:bg-amber-100/70'
                  : 'hover:bg-white/5 light:hover:bg-stone-200/60'
              }`}
            >
              <span className="font-semibold tracking-tight">{seg.text}</span>
              {/* Musical ligature / slur SVG arc connecting the blended words */}
              <svg
                viewBox="0 0 100 12"
                preserveAspectRatio="none"
                className="mt-0.5 h-2.5 w-full overflow-visible"
                aria-hidden="true"
              >
                <path
                  d="M 4 2 Q 50 13 96 2"
                  fill="none"
                  className={`${style.slur} transition-all duration-150`}
                  strokeWidth={isSelected ? 2.6 : 1.9}
                  strokeLinecap="round"
                />
              </svg>
              <span
                className={`mt-0.5 font-mono text-[11px] leading-none font-semibold ${style.hintText}`}
              >
                {shortSound}
              </span>
            </button>
          );
        })}
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {features.map((feat, idx) => {
          const isSelected = selectedIdx === idx;
          const labels = PHENOMENON_LABELS[feat.phenomenon];
          const style = PHENOMENON_STYLE[feat.phenomenon];
          return (
            <button
              key={`${feat.written}-${idx}`}
              type="button"
              onClick={() => setSelectedIdx(idx)}
              className={`flex flex-col rounded-xl border p-3 text-left transition duration-150 ${
                isSelected
                  ? 'border-amber-400/60 bg-amber-500/10 light:border-amber-400 light:bg-amber-50/90'
                  : 'border-[var(--border-surface)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--ink-primary)]">
                  “{feat.written}”
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${style.badge}`}
                >
                  {labels.human}
                  {showTechnicalLabels ? ` · ${labels.technical}` : ''}
                </span>
              </div>
              <span className="mt-1 text-xs text-[var(--ink-secondary)]">
                → {feat.spoken_hint}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
