import { Check, Flame } from 'lucide-react';
import type { ReviewLogEntry } from '../engine/weakness';

interface DailyProgressBentoProps {
  reviewLogs: readonly ReviewLogEntry[];
  streak: number;
  dailyGoal?: number;
}

const WEEKDAY_LETTERS_MON_FIRST = ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as const;

function toLocalDayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Computes current week's Mon-Sun activity status + today's completed phrase count
 * directly from local reviewLogs.
 */
export function buildWeeklyCalendar(
  reviewLogs: readonly ReviewLogEntry[],
  now: Date = new Date(),
): {
  todayCount: number;
  days: Array<{ letter: string; dayKey: string; count: number; isToday: boolean; isFuture: boolean }>;
} {
  const countsByDay = new Map<string, number>();
  for (const log of reviewLogs) {
    const dt = new Date(log.reviewedAt);
    if (Number.isNaN(dt.getTime())) continue;
    const key = toLocalDayKey(dt);
    countsByDay.set(key, (countsByDay.get(key) ?? 0) + 1);
  }

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayKey = toLocalDayKey(todayStart);
  // Convert JS getDay (0=Sun..6=Sat) -> Monday-first index (0=Mon..6=Sun)
  const monOffset = (todayStart.getDay() + 6) % 7;
  const monday = new Date(todayStart);
  monday.setDate(todayStart.getDate() - monOffset);

  const days = WEEKDAY_LETTERS_MON_FIRST.map((letter, idx) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + idx);
    const key = toLocalDayKey(d);
    return {
      letter,
      dayKey: key,
      count: countsByDay.get(key) ?? 0,
      isToday: key === todayKey,
      isFuture: d.getTime() > todayStart.getTime(),
    };
  });

  return {
    todayCount: countsByDay.get(todayKey) ?? 0,
    days,
  };
}

export function DailyProgressBento({
  reviewLogs,
  streak,
  dailyGoal = 6,
}: DailyProgressBentoProps) {
  const { todayCount, days } = buildWeeklyCalendar(reviewLogs);
  const progressRatio = Math.min(1, todayCount / Math.max(1, dailyGoal));
  const goalMet = todayCount >= dailyGoal;

  // SVG ring geometry
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progressRatio);

  return (
    <div className="surface-card flex flex-col justify-between rounded-3xl p-5 sm:p-6">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold tracking-wide text-[var(--ink-muted)] uppercase">
            Meta de hoy
          </p>
          <h2 className="text-xl font-extrabold tracking-tight text-[var(--ink-primary)]">
            {goalMet ? '¡Meta cumplida!' : `${Math.max(0, dailyGoal - todayCount)} frases para hoy`}
          </h2>
          <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
            {goalMet
              ? `Ya completaste ${todayCount} frases hoy. Tu oído te lo agradece.`
              : 'Solo 6 frases al día bastan para destrabar el oído de forma constante.'}
          </p>
        </div>

        {/* SVG Daily Goal Ring */}
        <div className="relative flex h-22 w-22 shrink-0 items-center justify-center">
          <svg viewBox="0 0 84 84" className="h-22 w-22 -rotate-90" aria-hidden="true">
            <circle
              cx="42"
              cy="42"
              r={radius}
              fill="none"
              strokeWidth="7"
              className="stroke-white/10 light:stroke-stone-200"
            />
            <circle
              cx="42"
              cy="42"
              r={radius}
              fill="none"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className={`transition-all duration-300 ${
                goalMet
                  ? 'stroke-amber-400 light:stroke-amber-500'
                  : 'stroke-emerald-400 light:stroke-emerald-600'
              }`}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            {goalMet ? (
              <Check className="h-6 w-6 text-amber-400 light:text-amber-600" />
            ) : (
              <>
                <span className="font-display text-lg leading-none font-extrabold tabular-nums text-[var(--ink-primary)]">
                  {todayCount}
                </span>
                <span className="mt-0.5 text-[10px] font-medium text-[var(--ink-muted)]">
                  de {dailyGoal}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 7-day L M X J V S D streak strip */}
      <div className="mt-5 border-t border-[var(--border-surface)] pt-4">
        <div className="mb-2.5 flex items-center justify-between text-xs">
          <span className="font-semibold text-[var(--ink-secondary)]">Tu semana</span>
          <span className="inline-flex items-center gap-1 font-bold text-amber-300 light:text-amber-800">
            <Flame className="h-3.5 w-3.5 text-amber-400 light:text-amber-600" />
            {streak === 1 ? '1 día seguido' : `${streak} días seguidos`}
          </span>
        </div>
        <div className="grid grid-cols-7 gap-1.5" aria-label="Calendario de actividad semanal">
          {days.map((d) => {
            const active = d.count > 0;
            return (
              <div
                key={d.dayKey}
                title={
                  active
                    ? `${d.letter}: ${d.count} ${d.count === 1 ? 'frase' : 'frases'}`
                    : `${d.letter}: sin actividad`
                }
                className={`flex flex-col items-center justify-center rounded-xl py-2 text-xs font-bold transition ${
                  active
                    ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40 light:bg-emerald-100 light:text-emerald-900 light:ring-emerald-300'
                    : d.isToday
                      ? 'bg-[var(--bg-subtle)] text-[var(--ink-primary)] ring-1 ring-amber-400/60'
                      : d.isFuture
                        ? 'bg-[var(--bg-subtle)]/50 text-[var(--ink-muted)] opacity-55'
                        : 'bg-[var(--bg-subtle)] text-[var(--ink-muted)]'
                }`}
              >
                <span>{d.letter}</span>
                <span
                  className={`mt-1 h-1.5 w-1.5 rounded-full ${
                    active
                      ? 'bg-emerald-400 light:bg-emerald-600'
                      : d.isToday
                        ? 'bg-amber-400 light:bg-amber-600'
                        : 'bg-transparent'
                  }`}
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
