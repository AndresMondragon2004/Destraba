import { useEffect, useRef, useState } from 'react';
import { Mic, Play, RotateCcw, Square, Volume2 } from 'lucide-react';
import { audioPlayer } from '../engine/audioPlayer';
import {
  VoiceRecorder,
  disposeRecordedTake,
  playTrimmedTake,
  stopTrimmedTake,
  type RecordedTake,
} from '../engine/recorder';

interface VoiceCompareABProps {
  cardId: string;
  nativeAudioUrl: string;
}

const MAX_SECONDS = 12;

export function VoiceCompareAB({ cardId, nativeAudioUrl }: VoiceCompareABProps) {
  const recorderRef = useRef<VoiceRecorder | null>(null);
  const takeRef = useRef<RecordedTake | null>(null);
  const playSeqRef = useRef(0);

  const [isRecording, setIsRecording] = useState(false);
  const [startingMic, setStartingMic] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [take, setTake] = useState<RecordedTake | null>(null);
  const [playbackPhase, setPlaybackPhase] = useState<'idle' | 'native' | 'user'>('idle');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      playSeqRef.current++;
      stopTrimmedTake();
      recorderRef.current?.cancel();
      disposeRecordedTake(takeRef.current);
      takeRef.current = null;
    };
  }, [cardId]);

  useEffect(() => {
    setTake(null);
    setError(null);
    setIsRecording(false);
    setStartingMic(false);
    setElapsedSec(0);
    setPlaybackPhase('idle');
  }, [cardId]);

  useEffect(() => {
    if (!isRecording) return;
    const start = Date.now();
    const id = setInterval(() => {
      setElapsedSec(Math.min(MAX_SECONDS, (Date.now() - start) / 1000));
    }, 100);
    return () => clearInterval(id);
  }, [isRecording]);

  const handleStartRecording = async () => {
    if (startingMic || isRecording) return;
    setError(null);
    playSeqRef.current++;
    audioPlayer.stop();
    stopTrimmedTake();
    disposeRecordedTake(takeRef.current);
    takeRef.current = null;
    setTake(null);
    setPlaybackPhase('idle');

    if (!recorderRef.current) {
      recorderRef.current = new VoiceRecorder();
    }

    setStartingMic(true);
    try {
      await recorderRef.current.start({
        maxDurationMs: MAX_SECONDS * 1000,
        onAutoStop: (autoTake) => {
          takeRef.current = autoTake;
          setTake(autoTake);
          setIsRecording(false);
        },
        onError: (err) => {
          setIsRecording(false);
          setError(err instanceof Error ? err.message : 'Error procesando tu grabación.');
        },
      });
      // Only mark recording AFTER getUserMedia + MediaRecorder.start() actually succeed
      setElapsedSec(0);
      setIsRecording(true);
    } catch (err) {
      setIsRecording(false);
      setError(
        err instanceof Error
          ? err.message
          : 'No pudimos acceder al micrófono. Verifica permisos en tu navegador.',
      );
    } finally {
      setStartingMic(false);
    }
  };

  const handleStopRecording = async () => {
    if (!recorderRef.current?.isRecording) return;
    try {
      const recorded = await recorderRef.current.stop();
      takeRef.current = recorded;
      setTake(recorded);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al procesar tu audio.');
    } finally {
      setIsRecording(false);
    }
  };

  const handleCompareAB = async () => {
    if (!take) return;
    if (playbackPhase !== 'idle') {
      playSeqRef.current++;
      audioPlayer.stop();
      stopTrimmedTake();
      setPlaybackPhase('idle');
      return;
    }

    const seq = ++playSeqRef.current;
    setError(null);
    try {
      setPlaybackPhase('native');
      const nativeRes = await audioPlayer.play(nativeAudioUrl);
      if (seq !== playSeqRef.current || !nativeRes.completed) return;

      await new Promise((r) => setTimeout(r, 280));
      if (seq !== playSeqRef.current) return;

      setPlaybackPhase('user');
      await playTrimmedTake(take);
    } catch {
      if (seq === playSeqRef.current) {
        setError('No se pudo reproducir la comparación A/B.');
      }
    } finally {
      if (seq === playSeqRef.current) {
        setPlaybackPhase('idle');
      }
    }
  };

  const handlePlayUserOnly = async () => {
    if (!take || playbackPhase !== 'idle') return;
    const seq = ++playSeqRef.current;
    setError(null);
    audioPlayer.stop();
    try {
      setPlaybackPhase('user');
      await playTrimmedTake(take);
    } catch {
      if (seq === playSeqRef.current) {
        setError('No se pudo reproducir tu voz.');
      }
    } finally {
      if (seq === playSeqRef.current) {
        setPlaybackPhase('idle');
      }
    }
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 light:border-slate-200 light:bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-100 light:text-slate-900">
            Practica tu voz <span className="font-normal text-slate-400">(opcional · máx 12s)</span>
          </p>
          <p className="text-xs text-slate-400 light:text-slate-600">
            Escucha el nativo y compáralo directo con tu propia voz al instante.
          </p>
        </div>

        {!isRecording && !take && (
          <button
            type="button"
            disabled={startingMic}
            onClick={handleStartRecording}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-500/15 px-3.5 py-2 text-sm font-semibold text-emerald-300 ring-1 ring-emerald-500/40 transition hover:bg-emerald-500/25 disabled:opacity-50 light:bg-emerald-50 light:text-emerald-700"
          >
            <Mic className="h-4 w-4" />
            {startingMic ? 'Abriendo micrófono...' : 'Graba y compárate'}
          </button>
        )}

        {isRecording && (
          <button
            type="button"
            onClick={handleStopRecording}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-rose-500 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-400"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
            Detener ({elapsedSec.toFixed(1)}s / {MAX_SECONDS}s)
          </button>
        )}
      </div>

      {isRecording && (
        <div className="mt-3 flex items-center gap-3 rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-300 light:text-rose-700">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-500" />
          <span>Grabando... repite la frase imitando el ritmo y cómo se unen las palabras.</span>
        </div>
      )}

      {take && !isRecording && (
        <div className="mt-3 space-y-3">
          <div className="flex h-12 items-end gap-1 rounded-lg bg-slate-950/70 px-3 py-2 light:bg-slate-100">
            {take.waveformPeaks.map((amp, i) => (
              <div
                key={i}
                style={{ height: `${Math.round(amp * 100)}%` }}
                className={`flex-1 rounded-full transition-colors ${
                  playbackPhase === 'user' ? 'bg-emerald-400' : 'bg-slate-600 light:bg-slate-400'
                }`}
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCompareAB}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-500 px-3.5 py-2 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
            >
              <Volume2 className="h-4 w-4" />
              {playbackPhase === 'native'
                ? 'Nativo... (toca para parar)'
                : playbackPhase === 'user'
                  ? 'Tu voz... (toca para parar)'
                  : 'Nativo → Tu voz (A/B)'}
            </button>

            <button
              type="button"
              onClick={handlePlayUserOnly}
              disabled={playbackPhase !== 'idle'}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 light:border-slate-300 light:text-slate-700 light:hover:bg-slate-100"
            >
              <Play className="h-3.5 w-3.5" />
              Solo mi voz ({(take.durationMs / 1000).toFixed(1)}s)
            </button>

            <button
              type="button"
              onClick={handleStartRecording}
              disabled={playbackPhase !== 'idle'}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 light:border-slate-300 light:text-slate-600 light:hover:bg-slate-100"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Grabar otra vez
            </button>
          </div>
          <p className="text-[11px] text-slate-500">
            Silencio inicial y final recortado · se descarta automáticamente al pasar de tarjeta.
          </p>
        </div>
      )}

      {error && (
        <p className="mt-2 rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-300 light:text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}
