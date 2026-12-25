import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, CheckCircle2, CloudDownload, RefreshCw, Trash2 } from 'lucide-react';
import type { StoredCardState } from '../engine/fsrs';
import {
  downloadPackForOffline,
  formatBytesMb,
  getPackCachedStatus,
  removePackFromOffline,
  type OfflineProgress,
} from '../engine/offlineCache';
import {
  TRACK_META,
  type LearningTrack,
  type PackManifestEntry,
} from '../types/content';

interface RoutesCatalogProps {
  packs: PackManifestEntry[];
  unavailablePackIds: ReadonlySet<string>;
  activeTrack: LearningTrack;
  cardStates: ReadonlyMap<string, StoredCardState>;
  offlineVersion: number;
  onStartPack: (pack: PackManifestEntry) => void;
  onRetryLoadPack: (pack: PackManifestEntry) => Promise<void>;
  onSelectTrack: (track: LearningTrack) => void;
  onOfflineChanged: () => void;
}

const TRACK_FILTERS: Array<{ id: 'all' | LearningTrack; label: string }> = [
  { id: 'all', label: 'Todos los packs' },
  { id: 'foundations', label: '☀️ Día a Día' },
  { id: 'everyday', label: '✈️ Viajes y Vida Real' },
  { id: 'tech_remote', label: '💼 Remoto y Tech' },
];

export function RoutesCatalog({
  packs,
  unavailablePackIds,
  activeTrack,
  cardStates,
  offlineVersion,
  onStartPack,
  onRetryLoadPack,
  onSelectTrack,
  onOfflineChanged,
}: RoutesCatalogProps) {
  const [filter, setFilter] = useState<'all' | LearningTrack>('all');
  const [cacheStatus, setCacheStatus] = useState<
    Record<string, { cached: number; total: number; isComplete: boolean }>
  >({});
  const [busyPackId, setBusyPackId] = useState<string | null>(null);
  const [busyProgress, setBusyProgress] = useState<OfflineProgress | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const refreshCacheStatuses = useCallback(async () => {
    const entries = await Promise.all(
      packs.map(async (p) => [p.pack_id, await getPackCachedStatus(p)] as const),
    );
    setCacheStatus(Object.fromEntries(entries));
  }, [packs]);

  useEffect(() => {
    void refreshCacheStatuses();
  }, [refreshCacheStatuses, offlineVersion]);

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const handleDownloadPack = async (pack: PackManifestEntry) => {
    if (busyPackId) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setBusyPackId(pack.pack_id);
    setBusyProgress({ completed: 0, total: pack.audio_urls.length + 1, failed: 0 });

    try {
      await downloadPackForOffline(pack, (p) => setBusyProgress(p), controller.signal);
      if (unavailablePackIds.has(pack.pack_id)) {
        await onRetryLoadPack(pack);
      }
      await refreshCacheStatuses();
      onOfflineChanged();
    } finally {
      setBusyPackId(null);
      setBusyProgress(null);
    }
  };

  const handleRemovePack = async (pack: PackManifestEntry) => {
    if (busyPackId) return;
    setBusyPackId(pack.pack_id);
    try {
      await removePackFromOffline(pack);
      await refreshCacheStatuses();
      onOfflineChanged();
    } finally {
      setBusyPackId(null);
    }
  };

  const handleRetryPack = async (pack: PackManifestEntry) => {
    setRetryingId(pack.pack_id);
    try {
      await onRetryLoadPack(pack);
    } finally {
      setRetryingId(null);
    }
  };

  const filteredPacks =
    filter === 'all' ? packs : packs.filter((p) => p.track === filter);

  return (
    <section className="space-y-5 py-2">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-white light:text-slate-950">
            <BookOpen className="h-6 w-6 text-emerald-400" />
            Rutas y Packs de Entrenamiento
          </h1>
          <p className="mt-1 text-sm text-slate-400 light:text-slate-600">
            Entrena cualquier tema a tu ritmo y guarda offline solo los packs que quieras llevar en
            modo avión.
          </p>
        </div>
      </div>

      {/* Active Route quick selector */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 light:border-slate-200 light:bg-white">
        <p className="text-xs font-semibold tracking-wide text-slate-400 uppercase">
          Tu ruta principal para sesiones diarias en “Hoy”
        </p>
        <div className="mt-2.5 grid gap-2 sm:grid-cols-3">
          {(['foundations', 'everyday', 'tech_remote'] as const).map((t) => {
            const meta = TRACK_META[t];
            const isActive = activeTrack === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => onSelectTrack(t)}
                className={`flex min-h-12 items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition ${
                  isActive
                    ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200 light:bg-emerald-50 light:text-emerald-900'
                    : 'border-slate-800 bg-slate-950/50 text-slate-300 hover:border-slate-700 light:border-slate-200 light:bg-slate-50 light:text-slate-700'
                }`}
              >
                <span className="text-lg" aria-hidden="true">
                  {meta.emoji}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold">{meta.label}</p>
                  <p className="text-[11px] opacity-75">
                    {isActive ? 'Ruta activa ✓' : 'Activar ruta'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Filter pills */}
      <div className="flex flex-wrap gap-2">
        {TRACK_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`min-h-10 rounded-full px-3.5 text-xs font-semibold transition ${
              filter === f.id
                ? 'bg-emerald-500 text-slate-950'
                : 'border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800 light:border-slate-200 light:bg-white light:text-slate-700'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Pack Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filteredPacks.map((pack) => {
          const seenInPack = Array.from(cardStates.values()).filter(
            (st) => st.packId === pack.pack_id,
          ).length;
          const pct = Math.round((seenInPack / Math.max(1, pack.card_count)) * 100);
          const status = cacheStatus[pack.pack_id];
          const isCached = Boolean(status?.isComplete);
          const isBusy = busyPackId === pack.pack_id;
          const isUnavailable = unavailablePackIds.has(pack.pack_id);
          const sizeLabel = formatBytesMb(pack.audio_bytes);

          const trackBadge =
            pack.track === 'foundations'
              ? { label: '☀️ Día a Día', cls: 'bg-amber-500/15 text-amber-300 light:bg-amber-100 light:text-amber-900' }
              : pack.track === 'everyday'
                ? { label: '✈️ Vida Real', cls: 'bg-sky-500/15 text-sky-300 light:bg-sky-100 light:text-sky-800' }
                : { label: '💼 Remoto & Tech', cls: 'bg-violet-500/15 text-violet-300 light:bg-violet-100 light:text-violet-800' };

          return (
            <div
              key={pack.pack_id}
              className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/75 p-4 transition hover:border-slate-700 light:border-slate-200 light:bg-white"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className={`rounded-full px-2.5 py-0.5 font-semibold ${trackBadge.cls}`}>
                    {trackBadge.label}
                  </span>
                  <span className="font-mono text-slate-400">
                    {pack.cefr_range[0]}–{pack.cefr_range[1]} · {pack.card_count} frases
                  </span>
                </div>

                <h3 className="mt-2.5 text-base font-bold text-white light:text-slate-950">
                  {pack.title_es}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-400 light:text-slate-600">
                  {pack.description_es}
                </p>
              </div>

              <div className="mt-4 space-y-2.5">
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-slate-400">
                    <span>Progreso</span>
                    <span>
                      {seenInPack}/{pack.card_count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800 light:bg-slate-200">
                    <div
                      className="h-full rounded-full bg-emerald-400"
                      style={{ width: `${Math.max(seenInPack > 0 ? 6 : 0, pct)}%` }}
                    />
                  </div>
                </div>

                {isBusy && busyProgress && (
                  <div className="space-y-1">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-sky-400 transition-all"
                        style={{
                          width: `${Math.round(
                            (busyProgress.completed / Math.max(1, busyProgress.total)) * 100,
                          )}%`,
                        }}
                      />
                    </div>
                    <p className="text-[10px] text-sky-300">
                      Guardando offline {busyProgress.completed}/{busyProgress.total}...
                    </p>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  {isUnavailable ? (
                    <button
                      type="button"
                      disabled={retryingId === pack.pack_id}
                      onClick={() => handleRetryPack(pack)}
                      className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      {retryingId === pack.pack_id ? 'Cargando...' : 'Sin conexión · Reintentar'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onStartPack(pack)}
                      className="min-h-10 flex-1 rounded-xl border border-slate-700 bg-slate-950/60 px-3 py-2 text-xs font-semibold text-slate-100 transition hover:border-emerald-500/50 hover:bg-emerald-500/10 hover:text-emerald-300 light:border-slate-300 light:bg-slate-50 light:text-slate-800"
                    >
                      Entrenar 6 frases →
                    </button>
                  )}

                  {isCached ? (
                    <button
                      type="button"
                      disabled={Boolean(busyPackId)}
                      onClick={() => handleRemovePack(pack)}
                      title="Quitar audios offline de este pack"
                      className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-2 text-[11px] font-semibold text-emerald-300 hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-50 light:bg-emerald-50 light:text-emerald-800"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Quitar</span>
                      <Trash2 className="h-3 w-3 opacity-70" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(busyPackId)}
                      onClick={() => handleDownloadPack(pack)}
                      title={`Descargar pack offline (${sizeLabel})`}
                      className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-slate-700 px-2.5 py-2 text-[11px] font-medium text-slate-300 hover:border-sky-400/50 hover:text-sky-300 disabled:opacity-50 light:border-slate-300 light:text-slate-700"
                    >
                      <CloudDownload className="h-3.5 w-3.5" />
                      <span>Offline · {sizeLabel}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
