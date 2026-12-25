export interface TrimOptions {
  threshold?: number;
  padMs?: number;
  minKeepMs?: number;
}

export interface StartRecordingOptions {
  maxDurationMs?: number;
  skipDecode?: boolean;
  onAutoStop?: (take: RecordedTake) => void | Promise<void>;
  onError?: (err: unknown) => void;
}

export interface RecordedTake {
  blob: Blob;
  mimeType: string;
  durationMs: number;
  trimmedBuffer: AudioBuffer | null;
  waveformPeaks: number[];
  fallbackUrl: string | null;
}

const MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/aac',
  'audio/ogg;codecs=opus',
];

export function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  for (const candidate of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(candidate)) {
        return candidate;
      }
    } catch {
      // Some older WebKit builds throw on malformed probes
    }
  }
  return '';
}

/**
 * Pure PCM leading/trailing silence trimmer (unit-tested in Vitest).
 * Keeps natural breath padding so clipped speech never sounds chopped off.
 */
export function trimSilenceFromSamples(
  samples: Float32Array,
  sampleRate: number,
  options: TrimOptions = {},
): Float32Array {
  if (samples.length === 0 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return new Float32Array(0);
  }

  const threshold = options.threshold ?? 0.015;
  const padSamples = Math.round(((options.padMs ?? 80) / 1000) * sampleRate);
  const minKeepSamples = Math.round(((options.minKeepMs ?? 250) / 1000) * sampleRate);

  const windowSize = Math.max(1, Math.round(sampleRate * 0.01));
  let firstActive = -1;
  let lastActive = -1;

  for (let start = 0; start < samples.length; start += windowSize) {
    const end = Math.min(samples.length, start + windowSize);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const s = samples[i]!;
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / (end - start));
    if (rms >= threshold) {
      if (firstActive === -1) firstActive = start;
      lastActive = end;
    }
  }

  if (firstActive === -1 || lastActive === -1) {
    return samples.slice();
  }

  let trimStart = Math.max(0, firstActive - padSamples);
  let trimEnd = Math.min(samples.length, lastActive + padSamples);

  if (trimEnd - trimStart < minKeepSamples) {
    trimEnd = Math.min(samples.length, trimStart + minKeepSamples);
    trimStart = Math.max(0, trimEnd - minKeepSamples);
  }

  return samples.slice(trimStart, trimEnd);
}

/**
 * Downsample mono PCM into normalized [0.08..1] peak bars for crisp UI waveform rendering.
 */
export function computeWaveformPeaks(samples: Float32Array, barCount = 32): number[] {
  if (barCount <= 0) return [];
  if (samples.length === 0) return Array.from({ length: barCount }, () => 0.1);

  const bucketSize = Math.max(1, Math.floor(samples.length / barCount));
  const rawPeaks: number[] = [];
  let maxPeak = 0.001;

  for (let b = 0; b < barCount; b++) {
    const start = b * bucketSize;
    const end = b === barCount - 1 ? samples.length : Math.min(samples.length, start + bucketSize);
    let peak = 0;
    for (let i = start; i < end; i++) {
      const abs = Math.abs(samples[i]!);
      if (abs > peak) peak = abs;
    }
    rawPeaks.push(peak);
    if (peak > maxPeak) maxPeak = peak;
  }

  return rawPeaks.map((p) => Number(Math.max(0.08, Math.min(1, p / maxPeak)).toFixed(3)));
}

let sharedAudioContext: AudioContext | null = null;
let activeTakeStopper: (() => void) | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
    sharedAudioContext = new Ctor();
  }
  return sharedAudioContext;
}

export function stopTrimmedTake(): void {
  const stop = activeTakeStopper;
  activeTakeStopper = null;
  if (stop) stop();
}

export async function playTrimmedTake(take: RecordedTake): Promise<{ completed: boolean }> {
  stopTrimmedTake();

  if (take.trimmedBuffer) {
    const ctx = getAudioContext();
    if (ctx) {
      // Covers both 'suspended' and iOS Safari's 'interrupted' state
      if (ctx.state !== 'running') {
        await ctx.resume();
      }
      return new Promise<{ completed: boolean }>((resolve) => {
        let settled = false;
        const source = ctx.createBufferSource();
        source.buffer = take.trimmedBuffer;
        source.connect(ctx.destination);

        const finish = (completed: boolean) => {
          if (settled) return;
          settled = true;
          source.onended = null;
          if (activeTakeStopper === cancel) activeTakeStopper = null;
          resolve({ completed });
        };

        const cancel = () => {
          try {
            source.stop();
          } catch {
            // Ignore already-stopped source
          }
          finish(false);
        };

        activeTakeStopper = cancel;
        source.onended = () => finish(true);
        source.start(0);
      });
    }
  }

  const url = take.fallbackUrl ?? URL.createObjectURL(take.blob);
  take.fallbackUrl = url;
  return new Promise<{ completed: boolean }>((resolve, reject) => {
    let settled = false;
    const el = new Audio(url);

    const finish = (completed: boolean) => {
      if (settled) return;
      settled = true;
      el.onended = null;
      el.onerror = null;
      if (activeTakeStopper === cancel) activeTakeStopper = null;
      resolve({ completed });
    };

    const cancel = () => {
      try {
        el.pause();
      } catch {
        // Ignore
      }
      finish(false);
    };

    activeTakeStopper = cancel;
    el.onended = () => finish(true);
    el.onerror = () => {
      if (settled) return;
      settled = true;
      if (activeTakeStopper === cancel) activeTakeStopper = null;
      reject(new Error('No se pudo reproducir tu grabación.'));
    };
    el.play().catch((err) => {
      if (settled) return;
      if (err instanceof DOMException && err.name === 'AbortError') {
        finish(false);
        return;
      }
      settled = true;
      if (activeTakeStopper === cancel) activeTakeStopper = null;
      reject(err);
    });
  });
}

export function disposeRecordedTake(take: RecordedTake | null | undefined): void {
  if (!take) return;
  stopTrimmedTake();
  if (take.fallbackUrl) {
    URL.revokeObjectURL(take.fallbackUrl);
    take.fallbackUrl = null;
  }
  take.trimmedBuffer = null;
}

export class VoiceRecorder {
  private mediaRecorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private maxTimer: ReturnType<typeof setTimeout> | null = null;
  private stopPromiseResolver: ((take: RecordedTake) => void) | null = null;
  private stopPromiseRejecter: ((err: unknown) => void) | null = null;
  private cancelSeq = 0;

  get isRecording(): boolean {
    return this.mediaRecorder?.state === 'recording';
  }

  async start(options: StartRecordingOptions = {}): Promise<void> {
    const { maxDurationMs = 12_000, skipDecode = false, onAutoStop, onError } = options;

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Tu navegador no soporta grabación de micrófono en este contexto.');
    }

    this.cancel();
    const token = ++this.cancelSeq;

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    // Guard: if user switched screens/cards while permission prompt was open, kill mic immediately!
    if (token !== this.cancelSeq) {
      for (const track of stream.getTracks()) track.stop();
      throw new Error('Grabación cancelada.');
    }

    this.stream = stream;
    this.chunks = [];

    const mimeType = pickSupportedMimeType();
    let recorder: MediaRecorder;
    try {
      const recOpts: MediaRecorderOptions = { audioBitsPerSecond: 32_000 };
      if (mimeType) recOpts.mimeType = mimeType;
      recorder = new MediaRecorder(stream, recOpts);
    } catch {
      try {
        recorder = new MediaRecorder(stream);
      } catch (fallbackErr) {
        this.releaseStream();
        throw fallbackErr;
      }
    }

    this.mediaRecorder = recorder;
    this.startedAt = Date.now();

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        this.chunks.push(event.data);
      }
    };

    recorder.onstop = async () => {
      const durationMs = Math.max(200, Date.now() - this.startedAt);
      const actualMime = recorder.mimeType || mimeType || 'audio/webm';
      const blob = new Blob(this.chunks, { type: actualMime });

      // CRITICAL iOS Safari fix: stop all mic tracks immediately so <audio> volume recovers!
      this.releaseStream();
      this.clearTimer();

      if (token !== this.cancelSeq) {
        return;
      }

      try {
        if (blob.size === 0) {
          throw new Error('No se capturó audio (0 bytes). Intenta hablar cerca del micrófono.');
        }

        const take = skipDecode
          ? {
              blob,
              mimeType: actualMime,
              durationMs,
              trimmedBuffer: null,
              waveformPeaks: [],
              fallbackUrl: null,
            }
          : await this.processRecordedBlob(blob, actualMime, durationMs);

        if (token !== this.cancelSeq) {
          disposeRecordedTake(take);
          return;
        }

        if (this.stopPromiseResolver) {
          const resolve = this.stopPromiseResolver;
          this.stopPromiseResolver = null;
          this.stopPromiseRejecter = null;
          resolve(take);
        } else if (onAutoStop) {
          try {
            await onAutoStop(take);
          } catch (cbErr) {
            onError?.(cbErr);
          }
        }
      } catch (err) {
        if (this.stopPromiseRejecter) {
          const reject = this.stopPromiseRejecter;
          this.stopPromiseResolver = null;
          this.stopPromiseRejecter = null;
          reject(err);
        } else {
          onError?.(err);
        }
      }
    };

    // CRITICAL iOS Safari fix: start() WITHOUT timeslice (timeslice fragments corrupt MP4 containers on iOS)
    try {
      recorder.start();
    } catch (startErr) {
      this.releaseStream();
      this.mediaRecorder = null;
      throw startErr;
    }

    this.maxTimer = setTimeout(() => {
      if (this.mediaRecorder?.state === 'recording') {
        this.mediaRecorder.stop();
      }
    }, maxDurationMs);
  }

  async stop(): Promise<RecordedTake> {
    if (!this.mediaRecorder || this.mediaRecorder.state !== 'recording') {
      throw new Error('No hay una grabación activa.');
    }
    return new Promise<RecordedTake>((resolve, reject) => {
      this.stopPromiseResolver = resolve;
      this.stopPromiseRejecter = reject;
      this.mediaRecorder!.stop();
    });
  }

  cancel(): void {
    this.cancelSeq++;
    this.clearTimer();
    const pendingReject = this.stopPromiseRejecter;
    this.stopPromiseResolver = null;
    this.stopPromiseRejecter = null;
    if (this.mediaRecorder && this.mediaRecorder.state === 'recording') {
      this.mediaRecorder.onstop = null;
      try {
        this.mediaRecorder.stop();
      } catch {
        // Ignore stop errors during teardown
      }
    }
    this.mediaRecorder = null;
    this.releaseStream();
    this.chunks = [];
    if (pendingReject) {
      pendingReject(new Error('Grabación cancelada.'));
    }
  }

  private clearTimer(): void {
    if (this.maxTimer !== null) {
      clearTimeout(this.maxTimer);
      this.maxTimer = null;
    }
  }

  private releaseStream(): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      }
      this.stream = null;
    }
  }

  private async processRecordedBlob(
    blob: Blob,
    mimeType: string,
    durationMs: number,
  ): Promise<RecordedTake> {
    const ctx = getAudioContext();
    if (!ctx) {
      return {
        blob,
        mimeType,
        durationMs,
        trimmedBuffer: null,
        waveformPeaks: Array.from({ length: 28 }, () => 0.35),
        fallbackUrl: URL.createObjectURL(blob),
      };
    }

    try {
      const arrayBuf = await blob.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      if (!Number.isFinite(decoded.sampleRate) || decoded.sampleRate <= 0) {
        throw new Error('Invalid decoded sampleRate');
      }
      const mono = decoded.getChannelData(0);
      const trimmed = trimSilenceFromSamples(mono, decoded.sampleRate);
      const trimmedBuffer = ctx.createBuffer(1, Math.max(1, trimmed.length), decoded.sampleRate);
      trimmedBuffer.getChannelData(0).set(trimmed);
      const waveformPeaks = computeWaveformPeaks(trimmed, 32);
      const trimmedDurationMs = Math.round((trimmed.length / decoded.sampleRate) * 1000);

      return {
        blob,
        mimeType,
        durationMs: trimmedDurationMs > 0 ? trimmedDurationMs : durationMs,
        trimmedBuffer,
        waveformPeaks,
        fallbackUrl: null,
      };
    } catch {
      return {
        blob,
        mimeType,
        durationMs,
        trimmedBuffer: null,
        waveformPeaks: Array.from({ length: 28 }, () => 0.4),
        fallbackUrl: URL.createObjectURL(blob),
      };
    }
  }
}
