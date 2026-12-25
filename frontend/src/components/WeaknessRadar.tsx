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
    <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-5 light:border-slate-200 light:bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-amber-400 uppercase light:text-amber-700">
            <Target className="h-4 w-4" />
            <span>Tu mapa de oído</span>
          </div>
          <p className="mt-1 text-sm text-slate-400 light:text-slate-600">
            {hasData
              ? 'Actualizado en tiempo real con tus repasos más recientes.'
              : 'Completa tu primera sesión o un reto de 60s para ver dónde enfocar tu oído.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onStartSprint(sprintCategory)}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-300 ring-1 ring-amber-500/40 transition hover:bg-amber-500/25 light:bg-amber-50 light:text-amber-800"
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
              ? 'bg-emerald-400'
              : item.masteryScore >= 45
                ? 'bg-amber-400'
                : 'bg-rose-400';

          return (
            <div key={item.category} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => onStartSprint(item.category)}
                  className="flex items-center gap-1.5 font-medium text-slate-200 hover:text-emerald-300 light:text-slate-800 light:hover:text-emerald-700"
                >
                  <span>{item.label}</span>
                  {isWeakest && (
                    <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-semibold text-rose-300 light:text-rose-700">
                      Prioridad
                    </span>
                  )}
                </button>
                <span className="tabular-nums text-slate-400">
                  {isMeasured ? `${item.masteryScore}% dominio` : 'Sin datos'}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800 light:bg-slate-200">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    isMeasured ? barColor : 'bg-slate-700 light:bg-slate-300'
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
