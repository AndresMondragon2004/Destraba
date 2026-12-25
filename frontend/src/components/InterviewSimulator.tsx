import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarClock,
  ChevronRight,
  HardDrive,
  Mic,
  Play,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  clearAllInterviewClips,
  db,
  deleteInterviewClip,
  getInterviewClipAudio,
  getInterviewClipsMeta,
  saveInterviewClip,
  type InterviewClipMeta,
  type InterviewStorageStats,
} from '../db/dexie';
import { audioPlayer } from '../engine/audioPlayer';
import { VoiceRecorder, disposeRecordedTake } from '../engine/recorder';
import {
  VOICE_LABELS,
  type InterviewPrompt,
  type InterviewPromptsPack,
  type LearningTrack,
} from '../types/content';

interface InterviewSimulatorProps {
  interviewPack: InterviewPromptsPack | null;
  activeTrack: LearningTrack;
}

const CATEGORY_LABELS: Record<InterviewPrompt['category'], string> = {
  everyday: 'Día a día',
  travel: 'Viajes',
  social: 'Social',
  behavioral: 'Conductual',
  technical: 'Técnica',
  architecture: 'Arquitectura',
  collaboration: 'Equipo',
  leadership: 'Liderazgo',
};

const MAX_INTERVIEW_SECONDS = 60;
const SEVEN_DAYS_MS = 7 * 86_400_000;

export function InterviewSimulator({ interviewPack, activeTrack }: InterviewSimulatorProps) {
  const [subTab, setSubTab] = useState<'everyday' | 'tech_remote'>(
    activeTrack === 'tech_remote' ? 'tech_remote' : 'everyday',
  );

  const visiblePrompts = useMemo(
    () => (interviewPack?.prompts ?? []).filter((p) => p.track === subTab),
    [interviewPack, subTab],
  );

  const [selectedId, setSelectedId] = useState<string>('');
  const [clips, setClips] = useState<InterviewClipMeta[]>([]);
  const [storage, setStorage] = useState<InterviewStorageStats>({
    clipCount: 0,
    totalBytes: 0,
    totalMegabytes: 0,
    promptsAttempted: 0,
  });
  const [showTranscript, setShowTranscript] = useState(false);
  const [isPlayingQuestion, setIsPlayingQuestion] = useState(false);
  const [startingMic, setStartingMic] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [playingClipId, setPlayingClipId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const recorderRef = useRef<VoiceRecorder | null>(null);
  const clipAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeClipUrlRef = useRef<string | null>(null);
  const questionPlaySeqRef = useRef(0);

  // Keep selectedId synced to visiblePrompts when subTab switches
  useEffect(() => {
    if (visiblePrompts.length > 0 && !visiblePrompts.some((p) => p.id === selectedId)) {
      setSelectedId(visiblePrompts[0]!.id);
    }
  }, [visiblePrompts, selectedId]);

  const loadClips = useCallback(async () => {
    const { clips: metaClips, stats } = await getInterviewClipsMeta(db);
    setClips(metaClips);
    setStorage(stats);
  }, []);

  const stopClipPlayback = useCallback(() => {
    if (clipAudioRef.current) {
      clipAudioRef.current.onended = null;
      clipAudioRef.current.onerror = null;
      clipAudioRef.current.pause();
      clipAudioRef.current = null;
    }
    if (activeClipUrlRef.current) {
      URL.revokeObjectURL(activeClipUrlRef.current);
      activeClipUrlRef.current = null;
    }
    setPlayingClipId(null);
  }, []);

  const stopAllMedia = useCallback(() => {
    questionPlaySeqRef.current++;
    audioPlayer.stop();
    setIsPlayingQuestion(false);
    stopClipPlayback();
    recorderRef.current?.cancel();
    setIsRecording(false);
    setStartingMic(false);
  }, [stopClipPlayback]);

  useEffect(() => {
    void loadClips();
    return () => {
      stopAllMedia();
    };
  }, [loadClips, stopAllMedia]);

  useEffect(() => {
    if (!isRecording) return;
    const start = Date.now();
    const id = setInterval(() => {
      setElapsedSec(Math.min(MAX_INTERVIEW_SECONDS, (Date.now() - start) / 1000));
    }, 100);
    return () => clearInterval(id);
  }, [isRecording]);

  const clipsByPrompt = useMemo(() => {
    const map = new Map<string, InterviewClipMeta[]>();
    for (const c of clips) {
      const list = map.get(c.promptId) ?? [];
      list.push(c);
      map.set(c.promptId, list);
    }
    return map;
  }, [clips]);

  if (!interviewPack || visiblePrompts.length === 0) {
    return (
      <section className="mx-auto max-w-xl py-10 text-center">
        <p className="text-base font-semibold text-white light:text-slate-900">
          El módulo Hablar aún no está descargado offline.
        </p>
        <p className="mt-1 text-xs text-slate-400">
          Conéctate o descárgalo desde Ajustes → Modo Avión para practicar sin internet.
        </p>
      </section>
    );
  }

  const prompt = visiblePrompts.find((p) => p.id === selectedId) ?? visiblePrompts[0]!;
  const promptClips = clipsByPrompt.get(prompt.id) ?? [];
  const firstClip = promptClips[0] ?? null;
  const latestClip = promptClips.length >= 2 ? promptClips[promptClips.length - 1]! : null;

  const firstTs = firstClip ? new Date(firstClip.createdAt).getTime() : null;
  const daysSinceFirst = firstTs !== null ? Math.floor((Date.now() - firstTs) / 86_400_000) : null;

  // FIXED Day 7 rule: even if user recorded 2 tries on Day 1, Day 7 is still due until a clip exists >= 7 days after Day 1!
  const hasDay7OrLaterClip =
    firstTs !== null &&
    promptClips.some((c) => new Date(c.createdAt).getTime() - firstTs >= SEVEN_DAYS_MS);
  const isPromptReadyForDay7 =
    firstTs !== null && Date.now() - firstTs >= SEVEN_DAYS_MS && !hasDay7OrLaterClip;

  const daysBetweenFirstAndLatest =
    firstClip && latestClip
      ? Math.floor(
          (new Date(latestClip.createdAt).getTime() - new Date(firstClip.createdAt).getTime()) /
            86_400_000,
        )
      : null;

  const handleSelectPrompt = (nextId: string) => {
    if (nextId === prompt.id) return;
    // CRITICAL: cancel any active recording & playback so audio is NEVER saved under the wrong prompt!
    stopAllMedia();
    setError(null);
    setSelectedId(nextId);
    setShowTranscript(false);
  };

  const handleSwitchSubTab = (next: 'everyday' | 'tech_remote') => {
    if (next === subTab) return;
    stopAllMedia();
    setError(null);
    setSubTab(next);
    setShowTranscript(false);
  };

  const handlePlayQuestion = async () => {
    if (isPlayingQuestion) {
      questionPlaySeqRef.current++;
      audioPlayer.stop();
      setIsPlayingQuestion(false);
      return;
    }

    stopClipPlayback();
    const seq = ++questionPlaySeqRef.current;
    setIsPlayingQuestion(true);
    setError(null);
    try {
      await audioPlayer.play(prompt.audio_url);
    } catch {
      if (seq === questionPlaySeqRef.current) {
        setError(
          !navigator.onLine
            ? 'Sin conexión y el audio de esta pregunta no está descargado todavía.'
            : 'No se pudo reproducir el audio de la pregunta.',
        );
      }
    } finally {
      if (seq === questionPlaySeqRef.current) {
        setIsPlayingQuestion(false);
      }
    }
  };

  const handlePlaySavedClip = async (clip: InterviewClipMeta) => {
    questionPlaySeqRef.current++;
    audioPlayer.stop();
    setIsPlayingQuestion(false);

    if (playingClipId === clip.id) {
      stopClipPlayback();
      return;
    }
    stopClipPlayback();
    setError(null);

    try {
      // Load binary ArrayBuffer on demand instead of pinning all clips in React state RAM
      const binary = await getInterviewClipAudio(clip.id, db);
      if (!binary) {
        setError('No se encontró el audio guardado.');
        return;
      }
      const blob = new Blob([binary.audioData], { type: binary.mimeType || 'audio/webm' });
      const url = URL.createObjectURL(blob);
      activeClipUrlRef.current = url;
      const audio = new Audio(url);
      clipAudioRef.current = audio;
      setPlayingClipId(clip.id);
      audio.onended = () => stopClipPlayback();
      audio.onerror = () => {
        stopClipPlayback();
        setError('No se pudo reproducir esta grabación en tu navegador.');
      };
      await audio.play();
    } catch {
      stopClipPlayback();
      setError('No se pudo reproducir esta grabación.');
    }
  };

  const persistRecordedBlob = async (
    targetPromptId: string,
    blob: Blob,
    mimeType: string,
    durationMs: number,
  ) => {
    const arrayBuffer = await blob.arrayBuffer();
    await saveInterviewClip(
      {
        promptId: targetPromptId,
        audioData: arrayBuffer,
        mimeType,
        durationMs,
      },
      db,
    );
    await loadClips();
  };

  const handleStartRecording = async () => {
    if (startingMic || isRecording) return;
    const lockedPromptId = prompt.id;
    setError(null);
    questionPlaySeqRef.current++;
    audioPlayer.stop();
    setIsPlayingQuestion(false);
    stopClipPlayback();

    if (!recorderRef.current) {
      recorderRef.current = new VoiceRecorder();
    }

    setStartingMic(true);
    try {
      await recorderRef.current.start({
        maxDurationMs: MAX_INTERVIEW_SECONDS * 1000,
        skipDecode: true, // Do NOT waste mobile RAM decoding 60s of PCM!
        onAutoStop: async (autoTake) => {
          setIsRecording(false);
          await persistRecordedBlob(
            lockedPromptId,
            autoTake.blob,
            autoTake.mimeType,
            autoTake.durationMs,
          );
          disposeRecordedTake(autoTake);
        },
        onError: (err) => {
          setIsRecording(false);
          setError(err instanceof Error ? err.message : 'Error al guardar tu grabación.');
        },
      });
      setElapsedSec(0);
      setIsRecording(true);
    } catch (err) {
      setIsRecording(false);
      setError(
        err instanceof Error
          ? err.message
          : 'No pudimos acceder al micrófono. Revisa permisos del navegador.',
      );
    } finally {
      setStartingMic(false);
    }
  };

  const handleStopRecording = async () => {
    if (!recorderRef.current?.isRecording) return;
    const lockedPromptId = prompt.id;
    try {
      const take = await recorderRef.current.stop();
      setIsRecording(false);
      await persistRecordedBlob(lockedPromptId, take.blob, take.mimeType, take.durationMs);
      disposeRecordedTake(take);
    } catch (err) {
      setIsRecording(false);
      setError(err instanceof Error ? err.message : 'Error al guardar tu grabación.');
    }
  };

  const handleDeleteClip = async (id: string) => {
    if (playingClipId === id) stopClipPlayback();
    await deleteInterviewClip(id, db);
    await loadClips();
  };

  const handleClearAll = async () => {
    stopClipPlayback();
    await clearAllInterviewClips(db);
    setConfirmClearAll(false);
    await loadClips();
  };

  const formatDateEs = (iso: string) =>
    new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });

  const voiceMeta = VOICE_LABELS[prompt.voice_id];

  return (
    <section className="space-y-5 py-2">
      {/* Header + Sub-tabs + Storage Meter */}
      <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/80 p-5 light:border-slate-200 light:bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-wide text-violet-400 uppercase light:text-violet-700">
              Simulador de Voz · Día 1 vs. Día 7
            </p>
            <h2 className="mt-1 text-xl font-bold text-white light:text-slate-950">
              Escucha tu propio salto en fluidez en 7 días
            </h2>
            <p className="mt-1 text-xs text-slate-400 light:text-slate-600">
              Graba tu respuesta hoy (30–60s) solo en tu dispositivo. Vuelve en una semana y compara
              Día 1 vs. Día 7 lado a lado.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2 text-xs light:border-slate-200 light:bg-slate-50">
              <HardDrive className="h-4 w-4 text-violet-400" />
              <div>
                <p className="font-semibold text-slate-200 light:text-slate-800">
                  {storage.totalMegabytes.toFixed(2)} MB usados
                </p>
                <p className="text-[11px] text-slate-400">
                  {storage.clipCount} grabaciones · {storage.promptsAttempted}/
                  {interviewPack.prompts.length} retos
                </p>
              </div>
            </div>

            {storage.clipCount > 0 &&
              (!confirmClearAll ? (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-rose-500/30 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/10 light:text-rose-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Borrar todas
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleClearAll}
                    className="min-h-10 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-500"
                  >
                    Sí, borrar {storage.clipCount}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="min-h-10 rounded-lg border border-slate-700 px-2.5 py-2 text-xs text-slate-300"
                  >
                    Cancelar
                  </button>
                </div>
              ))}
          </div>
        </div>

        {/* Sub-tabs: Everyday A2-B1 vs Tech/Remote Interviews B1-C1 */}
        <div className="inline-flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleSwitchSubTab('everyday')}
            className={`min-h-11 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              subTab === 'everyday'
                ? 'bg-emerald-500 text-slate-950'
                : 'border border-slate-700 text-slate-300 hover:bg-slate-800 light:border-slate-300 light:text-slate-700'
            }`}
          >
            💬 Conversación Real (A2–B1 · 8 retos)
          </button>
          <button
            type="button"
            onClick={() => handleSwitchSubTab('tech_remote')}
            className={`min-h-11 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              subTab === 'tech_remote'
                ? 'bg-violet-500 text-white'
                : 'border border-slate-700 text-slate-300 hover:bg-slate-800 light:border-slate-300 light:text-slate-700'
            }`}
          >
            💼 Entrevistas Remotas & Tech (B1–C1 · 15 retos)
          </button>
        </div>
      </div>

      {/* Main split layout */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left: Prompts list */}
        <div className="space-y-2 lg:col-span-5">
          <p className="px-1 text-xs font-semibold tracking-wide text-slate-400 uppercase">
            Retos ({visiblePrompts.length})
          </p>
          <div className="max-h-[540px] space-y-2 overflow-y-auto pr-1">
            {visiblePrompts.map((item, idx) => {
              const pClips = clipsByPrompt.get(item.id) ?? [];
              const first = pClips[0];
              const fTs = first ? new Date(first.createdAt).getTime() : null;
              const hasD7 =
                fTs !== null &&
                pClips.some((c) => new Date(c.createdAt).getTime() - fTs >= SEVEN_DAYS_MS);
              const readyForDay7 = fTs !== null && Date.now() - fTs >= SEVEN_DAYS_MS && !hasD7;
              const isSelected = item.id === prompt.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectPrompt(item.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl border p-3 text-left transition ${
                    isSelected
                      ? 'border-violet-400/70 bg-violet-500/15 light:bg-violet-50'
                      : 'border-slate-800 bg-slate-900/60 hover:border-slate-700 light:border-slate-200 light:bg-white'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="font-mono text-slate-500">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-300 light:bg-slate-100 light:text-slate-600">
                        {CATEGORY_LABELS[item.category]} · {item.cefr}
                      </span>
                      {readyForDay7 && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-semibold text-amber-300 light:text-amber-700">
                          ¡Toca Día 7!
                        </span>
                      )}
                      {hasD7 && (
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-semibold text-emerald-300 light:text-emerald-700">
                          Día 1 vs Día 7 ✓
                        </span>
                      )}
                      {!readyForDay7 && !hasD7 && pClips.length >= 1 && (
                        <span className="rounded bg-violet-500/20 px-1.5 py-0.5 text-violet-300 light:text-violet-700">
                          {pClips.length} {pClips.length === 1 ? 'toma' : 'tomas'}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-sm font-medium text-slate-100 light:text-slate-900">
                      {item.question}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />
                </button>
              );
            })}
          </div>
        </div>

        {/* Right: Active Prompt Workspace */}
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/85 p-5 lg:col-span-7 light:border-slate-200 light:bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="rounded-full bg-violet-500/15 px-3 py-1 text-xs font-semibold text-violet-300 light:text-violet-700">
              {CATEGORY_LABELS[prompt.category]} · {prompt.cefr} · ~{prompt.recommended_seconds}s
            </span>
            <span className="text-xs text-slate-400">
              Voz: {voiceMeta.name} ({voiceMeta.accent})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handlePlayQuestion}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-violet-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-400"
            >
              <Volume2 className="h-4 w-4" />
              {isPlayingQuestion ? 'Detener pregunta' : 'Escuchar pregunta'}
            </button>

            <button
              type="button"
              onClick={() => setShowTranscript((v) => !v)}
              className="min-h-11 rounded-xl border border-slate-700 px-3.5 text-xs font-medium text-slate-300 hover:bg-slate-800 light:border-slate-300 light:text-slate-700"
            >
              {showTranscript ? 'Ocultar texto' : 'Ver texto y traducción'}
            </button>
          </div>

          {showTranscript && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 light:border-slate-200 light:bg-slate-50">
              <p className="text-base font-medium text-slate-100 light:text-slate-900">
                “{prompt.question}”
              </p>
              <p className="mt-1.5 text-xs text-slate-400 light:text-slate-600">
                {prompt.question_es}
              </p>
            </div>
          )}

          {/* 3 Bullets Guide */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 light:border-slate-200 light:bg-slate-50">
            <p className="text-xs font-semibold tracking-wide text-emerald-400 uppercase light:text-emerald-700">
              {subTab === 'everyday' ? '3 pasos guía para responder' : '3 Bullets guía (estructura STAR)'}
            </p>
            <p className="mt-1 text-xs text-slate-400 light:text-slate-600">{prompt.context_es}</p>
            <ul className="mt-3 space-y-1.5 text-sm text-slate-200 light:text-slate-800">
              {prompt.star_bullets_es.map((bullet, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                  <span>{bullet}</span>
                </li>
              ))}
            </ul>

            <div className="mt-3 border-t border-slate-800 pt-3 light:border-slate-200">
              <p className="text-[11px] font-semibold text-slate-400 uppercase">Frases puente útiles</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {prompt.connectors.map((c) => (
                  <span
                    key={c}
                    className="rounded-md bg-slate-800 px-2 py-1 text-xs font-medium text-amber-200 light:bg-amber-100 light:text-amber-900"
                  >
                    {c}
                  </span>
                ))}
              </div>
              <p className="mt-2.5 text-xs text-slate-400 italic light:text-slate-600">
                Inicio sugerido: “{prompt.sample_opener_en}”
              </p>
            </div>
          </div>

          {/* Recorder Controls */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 light:border-slate-200 light:bg-slate-50">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-white light:text-slate-900">
                  {promptClips.length === 0
                    ? 'Graba tu respuesta — Día 1'
                    : isPromptReadyForDay7
                      ? '¡Pasaron 7+ días! Graba tu respuesta Día 7'
                      : `Grabar nuevo intento (#${promptClips.length + 1})`}
                </p>
                <p className="text-xs text-slate-400 light:text-slate-600">
                  Audio comprimido local (~180 KB por minuto). Máximo {MAX_INTERVIEW_SECONDS}s.
                </p>
              </div>

              {!isRecording ? (
                <button
                  type="button"
                  disabled={startingMic}
                  onClick={handleStartRecording}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Mic className="h-4 w-4" />
                  {startingMic ? 'Abriendo micrófono...' : 'Grabar respuesta'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStopRecording}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-rose-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-400"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  Detener y guardar ({elapsedSec.toFixed(0)}s / {MAX_INTERVIEW_SECONDS}s)
                </button>
              )}
            </div>

            {error && (
              <p className="mt-3 rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-300 light:text-rose-700">
                {error}
              </p>
            )}
          </div>

          {/* Day 1 vs Day 7 Comparison + ALL saved attempts list */}
          {firstClip && (
            <div className="space-y-3 rounded-xl border border-violet-500/30 bg-violet-500/5 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-violet-300 uppercase light:text-violet-800">
                  <CalendarClock className="h-4 w-4" />
                  <span>
                    {latestClip
                      ? hasDay7OrLaterClip && daysBetweenFirstAndLatest !== null
                        ? `Comparador Día 1 vs. Día ${daysBetweenFirstAndLatest + 1}`
                        : 'Comparador: Primer intento vs. Último intento'
                      : 'Día 1 guardado — vuelve en 7 días para comparar'}
                  </span>
                </p>
                {!hasDay7OrLaterClip && daysSinceFirst !== null && (
                  <span className="text-[11px] text-amber-300 light:text-amber-700">
                    {isPromptReadyForDay7
                      ? '¡Ya toca tu grabación de Día 7!'
                      : `Faltan ${Math.max(1, 7 - daysSinceFirst)} días para el reto Día 7`}
                  </span>
                )}
              </div>

              {/* All attempts accessible (never hiding intermediate takes) */}
              <div className="grid gap-2.5 sm:grid-cols-2">
                {promptClips.map((clip, i) => {
                  const isPlaying = playingClipId === clip.id;
                  const isFirst = i === 0;
                  const isLast = i === promptClips.length - 1 && promptClips.length > 1;
                  const dayOffset =
                    firstTs !== null
                      ? Math.floor((new Date(clip.createdAt).getTime() - firstTs) / 86_400_000)
                      : 0;
                  const label = isFirst
                    ? 'Día 1 (Intento #1)'
                    : dayOffset >= 7
                      ? `Día ${dayOffset + 1} (Intento #${clip.attemptNumber})`
                      : isLast
                        ? `Último (Intento #${clip.attemptNumber})`
                        : `Intento #${clip.attemptNumber}`;

                  return (
                    <div
                      key={clip.id}
                      className="flex flex-col justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 light:border-slate-200 light:bg-white"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-200 light:text-slate-900">
                          {label}
                        </span>
                        <span className="text-slate-400">{formatDateEs(clip.createdAt)}</span>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handlePlaySavedClip(clip)}
                          className={`inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                            isPlaying
                              ? 'bg-rose-500 text-white'
                              : 'bg-violet-500/20 text-violet-200 hover:bg-violet-500/30 light:bg-violet-100 light:text-violet-800'
                          }`}
                        >
                          {isPlaying ? (
                            <>
                              <Square className="h-3 w-3 fill-current" />
                              Pausar
                            </>
                          ) : (
                            <>
                              <Play className="h-3 w-3 fill-current" />
                              Escuchar ({Math.round(clip.durationMs / 1000)}s)
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteClip(clip.id)}
                          aria-label={`Eliminar ${label}`}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 text-slate-400 hover:border-rose-500/50 hover:text-rose-400 light:border-slate-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="text-[10px] text-slate-500">
                        {(clip.byteSize / 1024).toFixed(0)} KB · {clip.mimeType.split(';')[0]}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
