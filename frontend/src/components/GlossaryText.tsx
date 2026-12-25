import { useState } from 'react';
import { BookOpen, X } from 'lucide-react';
import type { GlossaryItem } from '../types/content';

interface GlossaryTextProps {
  text: string;
  glossary?: readonly GlossaryItem[];
  onTermSelect?: (item: GlossaryItem) => void;
}

interface Segment {
  text: string;
  item: GlossaryItem | null;
}

function splitGlossarySegments(text: string, glossary: readonly GlossaryItem[]): Segment[] {
  if (!text || glossary.length === 0) return [{ text, item: null }];

  const lower = text.toLowerCase();
  const spans: Array<{ start: number; end: number; item: GlossaryItem }> = [];

  for (const item of glossary) {
    const idx = lower.indexOf(item.term.toLowerCase());
    if (idx !== -1) {
      spans.push({ start: idx, end: idx + item.term.length, item });
    }
  }
  if (spans.length === 0) return [{ text, item: null }];

  spans.sort((a, b) => a.start - b.start || b.end - a.end);
  const clean: typeof spans = [];
  let cursor = 0;
  for (const s of spans) {
    if (s.start >= cursor) {
      clean.push(s);
      cursor = s.end;
    }
  }

  const out: Segment[] = [];
  let pos = 0;
  for (const s of clean) {
    if (s.start > pos) out.push({ text: text.slice(pos, s.start), item: null });
    out.push({ text: text.slice(s.start, s.end), item: s.item });
    pos = s.end;
  }
  if (pos < text.length) out.push({ text: text.slice(pos), item: null });
  return out;
}

/**
 * Renders text with gentle dotted underlines on glossary words so learners can tap
 * unfamiliar slang/jargon (e.g. "infra", "rain check", "carry-on") without any FSRS penalty.
 */
export function GlossaryText({ text, glossary = [], onTermSelect }: GlossaryTextProps) {
  const segments = splitGlossarySegments(text, glossary);

  return (
    <>
      {segments.map((seg, i) => {
        if (!seg.item) return <span key={i}>{seg.text}</span>;
        return (
          <button
            key={i}
            type="button"
            onClick={() => onTermSelect?.(seg.item!)}
            title={`Ver significado de "${seg.item.term}" (sin penalización)`}
            className="inline cursor-pointer rounded px-0.5 font-medium text-sky-300 underline decoration-sky-400/70 decoration-dotted underline-offset-4 transition hover:bg-sky-500/15 light:text-sky-700 light:decoration-sky-600/70"
          >
            {seg.text}
          </button>
        );
      })}
    </>
  );
}

interface GlossaryPopoverProps {
  item: GlossaryItem | null;
  onClose: () => void;
}

export function GlossaryPopover({ item, onClose }: GlossaryPopoverProps) {
  if (!item) return null;
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border border-sky-500/35 bg-sky-500/10 px-3.5 py-2.5 text-xs text-sky-200 light:border-sky-300 light:bg-sky-50 light:text-sky-900">
      <div className="flex items-start gap-2">
        <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-sky-400 light:text-sky-700" />
        <div>
          <span className="font-bold">“{item.term}”</span>: {item.meaning_es}{' '}
          <span className="opacity-70">(consulta libre, no penaliza)</span>
        </div>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Cerrar glosario"
        className="rounded p-0.5 hover:bg-sky-500/20"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function hasVisibleGlossaryTerm(
  texts: readonly string[],
  glossary?: readonly GlossaryItem[],
): boolean {
  if (!glossary || glossary.length === 0) return false;
  return texts.some((text) => {
    if (!text) return false;
    const lower = text.toLowerCase();
    return glossary.some((item) => lower.includes(item.term.toLowerCase()));
  });
}

export function useGlossaryPopover() {
  const [activeTerm, setActiveTerm] = useState<GlossaryItem | null>(null);
  return { activeTerm, setActiveTerm };
}
