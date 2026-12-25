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

const PHENOMENON_STYLE: Record<ConnectedSpeechPhenomenon, string> = {
  weak_form: 'bg-sky-500/15 text-sky-300 border-sky-500/35 light:text-sky-700 light:bg-sky-100',
  linking: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35 light:text-emerald-800 light:bg-emerald-100',
  reduction: 'bg-amber-500/15 text-amber-300 border-amber-500/35 light:text-amber-800 light:bg-amber-100',
  elision: 'bg-rose-500/15 text-rose-300 border-rose-500/35 light:text-rose-800 light:bg-rose-100',
  assimilation: 'bg-violet-500/15 text-violet-300 border-violet-500/35 light:text-violet-800 light:bg-violet-100',
  flap_t: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35 light:text-cyan-800 light:bg-cyan-100',
  contraction: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/35 light:text-fuchsia-800 light:bg-fuchsia-100',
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

export function ConnectedSpeechMap({
  text,
  features,
  showTechnicalLabels = false,
}: ConnectedSpeechMapProps) {
  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const segments = buildHighlightedSegments(text, features);

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 light:border-slate-200 light:bg-slate-50">
      <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold tracking-wide text-amber-400 uppercase light:text-amber-700">
        <AudioLines className="h-4 w-4" />
        <span>Cómo suena realmente al oído</span>
      </div>

      <p className="mb-3 text-lg leading-relaxed font-medium text-slate-100 light:text-slate-900">
        {segments.map((seg, i) => {
          if (seg.featureIndex === null) {
            return <span key={i}>{seg.text}</span>;
          }
          const feat = features[seg.featureIndex]!;
          const isSelected = selectedIdx === seg.featureIndex;
          return (
            <button
              key={i}
              type="button"
              onClick={() => setSelectedIdx(seg.featureIndex!)}
              className={`mx-0.5 inline-block rounded-md border px-1.5 py-0.5 text-left transition ${
                PHENOMENON_STYLE[feat.phenomenon]
              } ${isSelected ? 'ring-2 ring-amber-400/70' : 'opacity-90 hover:opacity-100'}`}
            >
              {seg.text}
            </button>
          );
        })}
      </p>

      <div className="grid gap-2 sm:grid-cols-2">
        {features.map((feat, idx) => {
          const isSelected = selectedIdx === idx;
          const labels = PHENOMENON_LABELS[feat.phenomenon];
          return (
            <button
              key={`${feat.written}-${idx}`}
              type="button"
              onClick={() => setSelectedIdx(idx)}
              className={`flex flex-col rounded-lg border p-2.5 text-left transition ${
                isSelected
                  ? 'border-amber-400/60 bg-amber-500/10 light:bg-amber-50'
                  : 'border-slate-800 bg-slate-950/60 hover:border-slate-700 light:border-slate-200 light:bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-100 light:text-slate-900">
                  “{feat.written}”
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                    PHENOMENON_STYLE[feat.phenomenon]
                  }`}
                >
                  {labels.human}
                  {showTechnicalLabels ? ` · ${labels.technical}` : ''}
                </span>
              </div>
              <span className="mt-1 text-xs text-slate-300 light:text-slate-600">
                → {feat.spoken_hint}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
