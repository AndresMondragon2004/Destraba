import { describe, expect, it, vi } from 'vitest';
import { buildWeeklyCalendar } from '../components/DailyProgressBento';
import { hasVisibleGlossaryTerm } from '../components/GlossaryText';
import { renderDiagnosticSharePng } from '../components/ShareCardCanvas';
import { buildDiagnosticSummary, type ReviewLogEntry } from '../engine/weakness';

describe('UI helpers — Glossary visibility, Weekly Bento & ShareCardCanvas', () => {
  it('computes Mon-Sun weekly calendar and today count accurately', () => {
    // 2026-06-10 is a Wednesday (index 2 in L M X J V S D)
    const now = new Date('2026-06-10T15:00:00');
    const logs: ReviewLogEntry[] = [
      {
        cardId: 'ba-001',
        packId: 'basics-everyday-a2',
        trapCategory: 'connected_speech',
        rating: 3,
        mode: 'choices',
        wasCorrect: true,
        reviewedAt: '2026-06-08T11:00:00', // Monday
      },
      {
        cardId: 'ba-002',
        packId: 'basics-everyday-a2',
        trapCategory: 'connected_speech',
        rating: 3,
        mode: 'choices',
        wasCorrect: true,
        reviewedAt: '2026-06-10T09:00:00', // Wednesday (today)
      },
      {
        cardId: 'ba-003',
        packId: 'basics-everyday-a2',
        trapCategory: 'connected_speech',
        rating: 3,
        mode: 'choices',
        wasCorrect: true,
        reviewedAt: '2026-06-10T09:05:00', // Wednesday (today)
      },
    ];

    const week = buildWeeklyCalendar(logs, now);
    expect(week.todayCount).toBe(2);
    expect(week.days.map((d) => d.letter)).toEqual(['L', 'M', 'X', 'J', 'V', 'S', 'D']);
    expect(week.days[0]!.count).toBe(1);
    expect(week.days[2]!.isToday).toBe(true);
    expect(week.days[2]!.count).toBe(2);
    expect(week.days[3]!.isFuture).toBe(true);
  });
  it('hides glossary tip when all glossary terms sit inside the blank (e.g. ba-016)', () => {
    const ba016Prompt = 'Could you ___ with these bags for a second?';
    const [beforeBlank = '', afterBlank = ''] = ba016Prompt.split('___');
    expect(
      hasVisibleGlossaryTerm(
        [beforeBlank, afterBlank],
        [{ term: 'give me a hand', meaning_es: 'echarme una mano / ayudarme' }],
      ),
    ).toBe(false);

    // Visible when glossary term is outside the blank (e.g. dg-002 "infra" / "roll this out")
    const dg002Prompt = "I'm still waiting to ___ from infra before we roll this out.";
    const [b2 = '', a2 = ''] = dg002Prompt.split('___');
    expect(
      hasVisibleGlossaryTerm(
        [b2, a2],
        [{ term: 'infra', meaning_es: 'equipo de infraestructura' }],
      ),
    ).toBe(true);
  });

  it('keeps all 5 category rows strictly above the footer (y < 938) even with a long 4+ line diagnosis', async () => {
    const summary = buildDiagnosticSummary(
      [
        { cardId: 'dc-001', trapCategory: 'tenses_auxiliaries', isCorrect: false },
        { cardId: 'dc-002', trapCategory: 'prepositions_es_en', isCorrect: true },
        { cardId: 'dc-003', trapCategory: 'connected_speech', isCorrect: false },
        { cardId: 'dc-004', trapCategory: 'phrasal_verbs', isCorrect: false },
        { cardId: 'dc-005', trapCategory: 'false_friends', isCorrect: false },
      ],
      new Date('2026-06-10T10:00:00Z'),
      { challengeSlug: 'calcos' },
    );
    // Simulate an extra-long 4-line Spanish diagnosis
    summary.diagnosisEs =
      'Es lo más común cuando aprendiste leyendo: en la vida real las palabras se unen y se acortan rapidísimo en frases cotidianas y entrevistas técnicas remotas. Tus prioridades hoy: Tiempos y Auxiliares, Connected Speech, Phrasal Verbs y Falsos Amigos.';

    const drawnTexts: Array<{ text: string; y: number }> = [];
    const fakeCtx = {
      createLinearGradient: () => ({ addColorStop: vi.fn() }),
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      arc: vi.fn(),
      measureText: (text: string) => ({ width: text.length * 14 }),
      fillText: (text: string, _x: number, y: number) => {
        drawnTexts.push({ text, y });
      },
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
      textAlign: 'left',
    };

    const origDocument = globalThis.document;
    const fakeBlob = new Blob(['png'], { type: 'image/png' });
    vi.stubGlobal('document', {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => fakeCtx,
        toBlob: (cb: (b: Blob | null) => void) => cb(fakeBlob),
      }),
    });

    try {
      const blob = await renderDiagnosticSharePng(summary, 'https://destraba.pages.dev/?reto=calcos');
      expect(blob).toBe(fakeBlob);

      const statusRows = drawnTexts.filter(
        (t) => t.text === 'Dominado ✓' || t.text === '¡Casi!' || t.text === 'Por entrenar',
      );
      expect(statusRows).toHaveLength(5);

      const footer = drawnTexts.find((t) => t.text.startsWith('Haz el reto gratis'))!;
      expect(footer).toBeDefined();
      expect(footer.y).toBe(984);

      const maxRowBaselineY = Math.max(...statusRows.map((r) => r.y));
      // Last row box extends +19px below baseline (rowHeight=52, baseline at rowY+33)
      const lastRowBottomY = maxRowBaselineY + 19;
      expect(lastRowBottomY).toBeLessThanOrEqual(910);
      expect(lastRowBottomY).toBeLessThan(footer.y - 40);
    } finally {
      vi.stubGlobal('document', origDocument);
    }
  });
});
