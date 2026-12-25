import { Flame, Target } from 'lucide-react';
import type { WeaknessCategoryStat } from '../engine/weakness';
import { TRAP_CATEGORY_LABELS, type TrapCategory } from '../types/content';

interface WeaknessRadarProps {
  stats: readonly WeaknessCategoryStat[];
  weakestCategory: TrapCategory | null;
  sprintFallbackCategory: TrapCategory;
  hasData: boolean;
  onStartSprint: (category: TrapCategory) => void;
}

export function WeaknessRadar({
  stats,
  weakestCategory,
  sprintFallbackCategory,
  hasData,
  onStartSprint,
}: WeaknessRadarProps) {
  const sprintCategory = weakestCategory ?? sprintFallbackCategory;
  const sprintMeta = TRAP_CATEGORY_LABELS[sprintCategory];

  return (
    <div className="surface-card rounded-3xl p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-amber-400 uppercase light:text-amber-800">
            <Target className="h-4 w-4" />
            <span>Tu mapa de oído</span>
          </div>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            {hasData
              ? 'Actualizado en tiempo real con tus repasos más recientes.'
              : 'Completa tu primera sesión o un reto de 60s para ver dónde enfocar tu oído.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onStartSprint(sprintCategory)}
          className="btn-tactile inline-flex min-h-11 items-center gap-2 rounded-xl bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-300 ring-1 ring-amber-500/40 hover:bg-amber-500/22 light:bg-amber-50 light:text-amber-900"
        >
          <Flame className="h-4 w-4" />
          Sprint de 3 min: {sprintMeta.shortLabel}
        </button>
      </div>

      <div className="mt-4 space-y-3">
        {stats.map((item) => {
          const isMeasured = item.sampleCount > 0;
          // NEVER show "Prioridad" badge on an unmeasured ("Sin datos") category
          const isWeakest = isMeasured && item.category === weakestCategory;
          const barColor =
            item.masteryScore >= 75
              ? 'bg-emerald-400 light:bg-emerald-600'
              : item.masteryScore >= 45
                ? 'bg-amber-400 light:bg-amber-500'
                : 'bg-rose-400 light:bg-rose-600';

          return (
            <div key={item.category} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => onStartSprint(item.category)}
                  className="flex items-center gap-1.5 font-medium text-[var(--ink-primary)] hover:text-emerald-300 light:hover:text-emerald-800"
                >
                  <span>{item.label}</span>
                  {isWeakest && (
                    <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-semibold text-rose-300 light:bg-rose-100 light:text-rose-800">
                      Prioridad
                    </span>
                  )}
                </button>
                <span className="tabular-nums text-[var(--ink-muted)]">
                  {isMeasured ? `${item.masteryScore}% dominio` : 'Sin datos'}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    isMeasured ? barColor : 'bg-white/12 light:bg-stone-300'
                  }`}
                  style={{ width: `${isMeasured ? Math.max(8, item.masteryScore) : 10}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
