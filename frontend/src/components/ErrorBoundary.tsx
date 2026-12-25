import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Download, RotateCcw } from 'lucide-react';
import { db, exportProgressJson } from '../db/dexie';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'Ocurrió un error inesperado en la interfaz.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Destraba ErrorBoundary caught:', error, info.componentStack);
  }

  private handleEmergencyExport = async () => {
    try {
      const json = await exportProgressJson(db);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `destraba-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      // Best-effort backup
    }
  };

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="flex min-h-dvh items-center justify-center bg-slate-950 p-6 text-slate-100">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-rose-500/30 bg-slate-900 p-6 text-center shadow-2xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-rose-500/15 text-rose-400">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-white">Algo salió mal en Destraba</h1>
          <p className="text-sm text-slate-300">
            Tu progreso sigue guardado en tu dispositivo. Puedes recargar la app o descargar un
            respaldo antes de continuar.
          </p>
          <p className="rounded-lg bg-slate-950 px-3 py-2 font-mono text-xs text-rose-300">
            {this.state.errorMessage}
          </p>
          <div className="flex flex-col gap-2.5 pt-2 sm:flex-row">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
            >
              <RotateCcw className="h-4 w-4" />
              Recargar app
            </button>
            <button
              type="button"
              onClick={this.handleEmergencyExport}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-700 px-4 text-sm font-medium text-slate-200 hover:bg-slate-800"
            >
              <Download className="h-4 w-4" />
              Respaldar JSON
            </button>
          </div>
        </div>
      </div>
    );
  }
}
