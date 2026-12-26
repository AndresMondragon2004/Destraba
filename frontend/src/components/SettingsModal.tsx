import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudDownload,
  Download,
  ExternalLink,
  Info,
  Keyboard,
  MessageSquarePlus,
  Moon,
  ShieldCheck,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import {
  GITHUB_ISSUES_URL,
  GITHUB_REPO_URL,
  buildFeedbackUrl,
  hasCustomFeedbackForm,
} from '../config/links';
import {
  MAX_BACKUP_JSON_BYTES,
  db,
  exportProgressJson,
  importProgressJson,
  validateBackupPayload,
} from '../db/dexie';
import {
  collectAllOfflineUrls,
  downloadUrlsForOffline,
  formatBytesMb,
  getCachedAudioCount,
  type OfflineProgress,
} from '../engine/offlineCache';
import type { PackManifest } from '../types/content';

interface SettingsModalProps {
  open: boolean;
  manifest: PackManifest | null;
  theme: 'dark' | 'light';
  classicRatings: boolean;
  showTechnicalLabels: boolean;
  soundEffectsEnabled: boolean;
  storagePersisted: boolean | null;
  onToggleTheme: () => void;
  onToggleClassicRatings: () => void;
  onToggleTechnicalLabels: () => void;
  onToggleSoundEffects: () => void;
  onProgressImported: () => Promise<void>;
  onOfflineChanged: () => void;
  onClose: () => void;
}

interface PendingImport {
  rawJson: string;
  cardsCount: number;
  logsCount: number;
  exportedAt: string;
}

export function SettingsModal({
  open,
  manifest,
  theme,
  classicRatings,
  showTechnicalLabels,
  soundEffectsEnabled,
  storagePersisted,
  onToggleTheme,
  onToggleClassicRatings,
  onToggleTechnicalLabels,
  onToggleSoundEffects,
  onProgressImported,
  onOfflineChanged,
  onClose,
}: SettingsModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [cachedCount, setCachedCount] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<OfflineProgress | null>(null);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);

  const totalAudioFiles = manifest?.total_audio_files ?? 0;
  const totalBytesLabel = manifest ? formatBytesMb(manifest.total_audio_bytes) : '—';

  useEffect(() => {
    if (!open || !manifest) return;
    const { audioUrls } = collectAllOfflineUrls(manifest);
    void getCachedAudioCount(audioUrls).then(setCachedCount);
    setPendingImport(null);
  }, [open, manifest]);

  // Close cleanly on Escape key
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  if (!open) return null;

  const handleExport = async () => {
    setStatusMsg(null);
    try {
      const json = await exportProgressJson(db);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `destraba-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      // Deferred revoke fixes broken downloads in iOS Safari & Firefox
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setStatusMsg({ kind: 'ok', text: 'Respaldo JSON descargado correctamente.' });
      await onProgressImported();
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'No se pudo exportar el respaldo.',
      });
    }
  };

  const handleSelectImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setStatusMsg(null);
    setPendingImport(null);

    if (file.size > MAX_BACKUP_JSON_BYTES) {
      setStatusMsg({ kind: 'err', text: 'El archivo supera el tamaño máximo permitido (5 MB).' });
      return;
    }

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const validated = validateBackupPayload(parsed);
      setPendingImport({
        rawJson: text,
        cardsCount: validated.cardStates.length,
        logsCount: validated.reviewLogs.length,
        exportedAt: validated.exported_at,
      });
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Archivo de respaldo inválido.',
      });
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingImport) return;
    setStatusMsg(null);
    try {
      const { importedCards, importedLogs } = await importProgressJson(pendingImport.rawJson, db);
      setPendingImport(null);
      await onProgressImported();
      setStatusMsg({
        kind: 'ok',
        text: `Respaldo restaurado: ${importedCards} tarjetas y ${importedLogs} repasos.`,
      });
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'No se pudo importar el respaldo.',
      });
    }
  };

  const handleDownloadAllOffline = async () => {
    if (!manifest || downloading) return;
    setStatusMsg(null);
    const { jsonUrls, audioUrls } = collectAllOfflineUrls(manifest);
    const controller = new AbortController();
    abortRef.current = controller;
    setDownloading(true);
    try {
      const res = await downloadUrlsForOffline(
        jsonUrls,
        audioUrls,
        (p) => setProgress(p),
        controller.signal,
      );
      const updated = await getCachedAudioCount(audioUrls);
      setCachedCount(updated);
      onOfflineChanged();
      setStatusMsg({
        kind: res.failed === 0 ? 'ok' : 'err',
        text:
          res.failed === 0
            ? `¡Listo para modo avión! ${updated}/${audioUrls.length} audios guardados offline.`
            : `Guardados ${updated}/${audioUrls.length} audios (${res.failed} fallaron; reintenta con conexión).`,
      });
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Error descargando audios offline.',
      });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Ajustes, modo sin conexión y respaldo"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="surface-card max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--border-surface)] pb-3">
          <h3 className="text-lg font-bold text-[var(--ink-primary)]">
            Ajustes, modo sin conexión y respaldo
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {/* Appearance & Preferences */}
          <div className="surface-subtle space-y-3 rounded-xl p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-[var(--ink-primary)]">Apariencia</p>
                <p className="text-xs text-[var(--ink-secondary)]">
                  Estudio oscuro o papel editorial claro
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleTheme}
                className="btn-tactile inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--ink-primary)]"
              >
                {theme === 'dark' ? (
                  <>
                    <Sun className="h-4 w-4 text-amber-400" />
                    Cambiar a claro
                  </>
                ) : (
                  <>
                    <Moon className="h-4 w-4 text-stone-700" />
                    Cambiar a oscuro
                  </>
                )}
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-[var(--border-surface)] pt-3">
              <div>
                <p className="text-xs font-semibold text-[var(--ink-primary)]">
                  Sonidos de interfaz (marimba suave)
                </p>
                <p className="text-[11px] text-[var(--ink-secondary)]">
                  Tonos breves generados al instante al acertar o cerrar una ronda (0 KB).
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={soundEffectsEnabled}
                onClick={onToggleSoundEffects}
                className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                  soundEffectsEnabled ? 'bg-emerald-500' : 'bg-stone-600 light:bg-stone-300'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                    soundEffectsEnabled ? 'translate-x-5' : ''
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-[var(--border-surface)] pt-3">
              <div>
                <p className="text-xs font-semibold text-[var(--ink-primary)]">
                  Botones de repaso clásicos (4 opciones)
                </p>
                <p className="text-[11px] text-[var(--ink-secondary)]">
                  Por defecto usamos 3 botones simples (Repasar pronto / Con esfuerzo / ¡La capté!).
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={classicRatings}
                onClick={onToggleClassicRatings}
                className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                  classicRatings ? 'bg-emerald-500' : 'bg-stone-600 light:bg-stone-300'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                    classicRatings ? 'translate-x-5' : ''
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-[var(--border-surface)] pt-3">
              <div>
                <p className="text-xs font-semibold text-[var(--ink-primary)]">
                  Etiquetas fonéticas técnicas
                </p>
                <p className="text-[11px] text-[var(--ink-secondary)]">
                  Añade términos como linking, flap t o elision junto a las explicaciones simples.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={showTechnicalLabels}
                onClick={onToggleTechnicalLabels}
                className={`relative h-6 w-11 shrink-0 rounded-full transition ${
                  showTechnicalLabels ? 'bg-emerald-500' : 'bg-stone-600 light:bg-stone-300'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                    showTechnicalLabels ? 'translate-x-5' : ''
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Offline Airplane Mode Download */}
          <div className="surface-subtle space-y-3 rounded-xl p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--ink-primary)]">
                  <CloudDownload className="h-4 w-4 text-emerald-400 light:text-emerald-700" />
                  Modo avión (sin conexión)
                </p>
                <p className="mt-0.5 text-xs text-slate-400 light:text-slate-600">
                  Audios en caché local: <strong>{cachedCount}</strong> / {totalAudioFiles} MP3s (
                  {totalBytesLabel} en total). También puedes bajar o quitar packs sueltos en{' '}
                  <strong>Rutas</strong>.
                </p>
              </div>
              {totalAudioFiles > 0 && cachedCount >= totalAudioFiles && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 light:text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Listo
                </span>
              )}
            </div>

            {downloading && progress && (
              <div className="space-y-1">
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800 light:bg-slate-200">
                  <div
                    className="h-full rounded-full bg-emerald-400 transition-all"
                    style={{
                      width: `${Math.round((progress.completed / Math.max(1, progress.total)) * 100)}%`,
                    }}
                  />
                </div>
                <p className="text-[11px] text-slate-400">
                  Descargando {progress.completed} / {progress.total} archivos...
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={handleDownloadAllOffline}
              disabled={downloading || !manifest}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/40 transition hover:bg-emerald-500/25 disabled:opacity-50 light:bg-emerald-50 light:text-emerald-800"
            >
              <CloudDownload className="h-4 w-4" />
              {downloading
                ? 'Guardando todo offline...'
                : `Descargar todo el catálogo para modo avión (${totalBytesLabel})`}
            </button>
          </div>

          {/* Local-first Backup Export / Import with Overwrite Confirmation */}
          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/50 p-4 light:border-slate-200 light:bg-slate-50">
            <div>
              <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-100 light:text-slate-900">
                <ShieldCheck className="h-4 w-4 text-sky-400" />
                Respaldo de tu progreso
              </p>
              <p className="mt-0.5 text-xs text-slate-400 light:text-slate-600">
                Tus datos viven solo en tu dispositivo. Exporta un archivo ligero cada semana para
                no perder tu avance si cambias de equipo o Safari limpia datos inactivos.
              </p>
            </div>

            <p className="text-[11px] text-slate-400">
              Almacenamiento persistente:{' '}
              <strong className={storagePersisted ? 'text-emerald-400' : 'text-amber-400'}>
                {storagePersisted === null
                  ? 'Verificando...'
                  : storagePersisted
                    ? 'Protegido'
                    : 'Estándar (usa Exportar .json)'}
              </strong>
            </p>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-300 ring-1 ring-sky-500/40 hover:bg-sky-500/25 light:bg-sky-50 light:text-sky-800"
              >
                <Download className="h-4 w-4" />
                Exportar .json
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 light:border-slate-300 light:text-slate-700"
              >
                <Upload className="h-4 w-4" />
                Importar .json
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleSelectImportFile}
                className="hidden"
              />
            </div>

            {pendingImport && (
              <div className="space-y-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200 light:bg-amber-50 light:text-amber-900">
                <p className="flex items-start gap-2 font-semibold">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <span>
                    ¿Reemplazar tu progreso actual con este respaldo? ({pendingImport.cardsCount}{' '}
                    tarjetas y {pendingImport.logsCount} repasos del{' '}
                    {new Date(pendingImport.exportedAt).toLocaleDateString('es-MX')})
                  </span>
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleConfirmImport}
                    className="min-h-10 flex-1 rounded-lg bg-amber-500 px-3 font-semibold text-slate-950 hover:bg-amber-400"
                  >
                    Sí, restaurar respaldo
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingImport(null)}
                    className="min-h-10 rounded-lg border border-amber-500/40 px-3 font-medium"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Keyboard shortcuts */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 light:border-slate-200 light:bg-slate-50">
            <p className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-300 uppercase light:text-slate-700">
              <Keyboard className="h-4 w-4" />
              Atajos de teclado en PC
            </p>
            <div className="mt-2.5 grid grid-cols-2 gap-y-1.5 text-xs text-slate-400">
              <span>Escuchar en modo natural</span>
              <span className="text-right font-mono text-[var(--ink-primary)]">Space</span>
              <span>Escuchar en modo claro</span>
              <span className="text-right font-mono text-[var(--ink-primary)]">
                Shift + Space
              </span>
              <span>Comprobar / Siguiente</span>
              <span className="text-right font-mono text-slate-200 light:text-slate-800">Enter</span>
              <span>Calificar tarjeta</span>
              <span className="text-right font-mono text-slate-200 light:text-slate-800">
                {classicRatings ? '1 · 2 · 3 · 4' : '1 · 2 · 3'}
              </span>
            </div>
          </div>

          {/* Suggestions & bug reports */}
          <div className="surface-subtle space-y-2.5 rounded-xl p-4">
            <div>
              <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--ink-primary)]">
                <MessageSquarePlus className="h-4 w-4 text-emerald-400 light:text-emerald-700" />
                Sugerencias y reportes
              </p>
              <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                ¿Notaste algún error en una frase o audio, o te gustaría pedir otro tema o idioma?
                {hasCustomFeedbackForm()
                  ? ' Cuéntanos en 30 segundos sin crear cuenta.'
                  : ' Tu opinión nos ayuda a mejorar Destraba.'}
              </p>
            </div>

            <a
              href={buildFeedbackUrl({ kind: 'general' })}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-tactile inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/40 transition hover:bg-emerald-500/25 light:bg-emerald-50 light:text-emerald-800"
            >
              <MessageSquarePlus className="h-4 w-4" />
              Enviar sugerencia o reportar error
              <ExternalLink className="h-3.5 w-3.5 opacity-80" />
            </a>
          </div>

          {/* About / Technical details tucked neatly here */}
          <div className="rounded-xl border border-slate-800/70 bg-slate-950/40 p-3.5 text-[11px] text-slate-400 light:border-slate-200 light:bg-slate-50">
            <p className="flex items-center gap-1.5 font-semibold text-slate-300 light:text-slate-700">
              <Info className="h-3.5 w-3.5" />
              Acerca de Destraba (v1.5 · Open Source)
            </p>
            <p className="mt-1 leading-relaxed">
              Repetición espaciada con FSRS-5, almacenamiento local en IndexedDB (sin servidor ni
              cuentas), contenido abierto bajo Open Pack Spec v1.1 (CC-BY-4.0) y voces pre-generadas
              con Kokoro-82M (Apache 2.0).
            </p>
            <div className="mt-2.5 flex flex-wrap gap-3 pt-1">
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-emerald-400 hover:underline light:text-emerald-700"
              >
                Código en GitHub
                <ExternalLink className="h-3 w-3" />
              </a>
              <a
                href={GITHUB_ISSUES_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-sky-400 hover:underline light:text-sky-700"
              >
                GitHub Issues (comunidad)
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>

          {statusMsg && (
            <p
              className={`rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                statusMsg.kind === 'ok'
                  ? 'bg-emerald-500/15 text-emerald-300 light:bg-emerald-50 light:text-emerald-800'
                  : 'bg-rose-500/15 text-rose-300 light:bg-rose-50 light:text-rose-800'
              }`}
            >
              {statusMsg.text}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
