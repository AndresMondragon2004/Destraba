import type { DiagnosticSummary } from '../engine/weakness';
import { TRAP_CATEGORY_LABELS } from '../types/content';

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 3,
): number {
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);

  const truncated = lines.length > maxLines;
  const visible = lines.slice(0, maxLines);
  if (truncated && visible.length > 0) {
    let last = visible[visible.length - 1]!;
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1).trimEnd();
    }
    visible[visible.length - 1] = `${last}…`;
  }

  let curY = y;
  for (const line of visible) {
    ctx.fillText(line, x, curY, maxWidth);
    curY += lineHeight;
  }
  return curY;
}

/**
 * Generates a high-DPI 1080x1080 shareable PNG card (Wordle-style result + Ear Archetype)
 * 100% locally in-browser via HTMLCanvasElement.
 *
 * Vertical budget (1080px canvas, outer frame y=56..1024):
 * - Header & score pill: y=96..196
 * - Result dots: y=228..288
 * - Archetype & diagnosis (max 3 lines): y=340..558
 * - 5 category rows (52px tall, 60px pitch = 292px): y=576..868 (clamped <= 608..900)
 * - Footer divider + URL: y=940..984 (40px margin inside bottom frame border at 1024)
 */
export async function renderDiagnosticSharePng(
  summary: DiagnosticSummary,
  shareUrl: string,
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;

  const size = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Warm audio-studio background gradient matching Destraba #121118 identity
  const bg = ctx.createLinearGradient(0, 0, size, size);
  bg.addColorStop(0, '#121118');
  bg.addColorStop(0.55, '#1a1923');
  bg.addColorStop(1, '#0c3b2e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Outer card frame (y = 56..1024)
  drawRoundRect(ctx, 56, 56, size - 112, size - 112, 44);
  ctx.fillStyle = 'rgba(26, 25, 35, 0.92)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
  ctx.stroke();

  // Brand header (RAE sentence case with clean Plus Jakarta Sans / Inter font)
  ctx.fillStyle = '#34d399';
  ctx.font = '700 30px "Plus Jakarta Sans Variable", "Plus Jakarta Sans", Inter, system-ui, sans-serif';
  ctx.fillText('Destraba · Inglés al oído', 112, 134);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 26px Inter, system-ui, sans-serif';
  ctx.fillText(summary.challengeTitleEs, 112, 176, size - 410);

  // Score pill top-right
  drawRoundRect(ctx, size - 276, 98, 164, 98, 26);
  ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.5)';
  ctx.stroke();
  ctx.fillStyle = '#6ee7b7';
  ctx.font = '800 50px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${summary.score}/${summary.total}`, size - 194, 165);
  ctx.textAlign = 'left';

  // Wordle-style result dots (drawn vector circles so they render identically on all OS/fonts)
  const dotRadius = 30;
  const dotGap = 92;
  const startX = 142;
  const dotY = 258;
  summary.answers.slice(0, 5).forEach((ans, idx) => {
    const cx = startX + idx * dotGap;
    ctx.beginPath();
    ctx.arc(cx, dotY, dotRadius, 0, Math.PI * 2);
    ctx.fillStyle = ans.isCorrect ? '#10b981' : ans.isNearMiss ? '#f59e0b' : '#f43f5e';
    ctx.fill();

    ctx.fillStyle = '#020617';
    ctx.font = '800 28px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(ans.isCorrect ? '✓' : ans.isNearMiss ? '~' : '×', cx, dotY + 10);
    ctx.textAlign = 'left';
  });

  // Archetype
  ctx.fillStyle = '#fbbf24';
  ctx.font = '700 24px "Plus Jakarta Sans Variable", "Plus Jakarta Sans", Inter, system-ui, sans-serif';
  ctx.fillText('Tu arquetipo de oído', 112, 342);

  ctx.fillStyle = '#f7f5f0';
  ctx.font = '800 52px "Plus Jakarta Sans Variable", "Plus Jakarta Sans", Inter, system-ui, sans-serif';
  ctx.fillText(summary.archetypeTitleEs, 112, 404, size - 224);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '400 26px Inter, system-ui, sans-serif';
  const nextY = wrapText(ctx, summary.diagnosisEs, 112, 454, size - 224, 36, 3);

  // Category breakdown badges — mathematically guaranteed to end <= y=900 (well above footer at 984)
  const rowHeight = 52;
  const rowPitch = 60;
  let rowY = Math.min(Math.max(nextY + 18, 574), 608);
  summary.answers.slice(0, 5).forEach((ans) => {
    const label = TRAP_CATEGORY_LABELS[ans.trapCategory].label;
    drawRoundRect(ctx, 112, rowY, size - 224, rowHeight, 16);
    ctx.fillStyle = ans.isCorrect
      ? 'rgba(16, 185, 129, 0.14)'
      : ans.isNearMiss
        ? 'rgba(245, 158, 11, 0.14)'
        : 'rgba(244, 63, 94, 0.14)';
    ctx.fill();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 23px Inter, system-ui, sans-serif';
    ctx.fillText(label, 138, rowY + 33, size - 430);

    ctx.textAlign = 'right';
    ctx.fillStyle = ans.isCorrect ? '#34d399' : ans.isNearMiss ? '#fbbf24' : '#fb7185';
    ctx.fillText(
      ans.isCorrect ? 'Dominado ✓' : ans.isNearMiss ? '¡Casi!' : 'Por entrenar',
      size - 138,
      rowY + 33,
    );
    ctx.textAlign = 'left';

    rowY += rowPitch;
  });

  // Subtle footer divider & deep-link (guaranteed >= 40px below last row and >= 40px inside frame)
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(112, 938);
  ctx.lineTo(size - 112, 938);
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 23px Inter, system-ui, sans-serif';
  ctx.fillText(`Haz el reto gratis (60s): ${shareUrl}`, 112, 984, size - 224);

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}
