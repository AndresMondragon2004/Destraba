import { afterEach, describe, expect, it, vi } from 'vitest';
import { VoiceRecorder, computeWaveformPeaks, trimSilenceFromSamples } from '../engine/recorder';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('engine/recorder — PCM silence trimming, validation & MediaRecorder safety', () => {
  it('trims leading and trailing silence while retaining padding and rejecting bad sampleRate', () => {
    const sampleRate = 1000;
    const samples = new Float32Array(2600);
    for (let i = 1000; i < 1600; i++) {
      samples[i] = Math.sin(i * 0.2) * 0.5;
    }

    const trimmed = trimSilenceFromSamples(samples, sampleRate, {
      threshold: 0.02,
      padMs: 80,
      minKeepMs: 250,
    });
    expect(trimmed.length).toBeGreaterThanOrEqual(720);
    expect(trimmed.length).toBeLessThanOrEqual(800);

    // Invalid sampleRate guards
    expect(trimSilenceFromSamples(samples, 0).length).toBe(0);
    expect(trimSilenceFromSamples(samples, Number.NaN).length).toBe(0);
    expect(trimSilenceFromSamples(samples, -48000).length).toBe(0);
  });

  it('computes normalized waveform peak bars in [0.08, 1]', () => {
    const samples = new Float32Array(320);
    for (let i = 0; i < 320; i++) samples[i] = i < 160 ? 0.1 : 0.8;
    const peaks = computeWaveformPeaks(samples, 16);
    expect(peaks).toHaveLength(16);
    expect(Math.max(...peaks)).toBe(1);
    expect(Math.min(...peaks)).toBeGreaterThanOrEqual(0.08);
  });

  it('starts MediaRecorder WITHOUT timeslice, falls back if options throw, and kills leaked tracks on cancel', async () => {
    const stopTrack = vi.fn();
    const fakeStream = { getTracks: () => [{ stop: stopTrack }] } as unknown as MediaStream;

    let resolveGetUserMedia!: (s: MediaStream) => void;
    const getUserMediaMock = vi.fn(
      () => new Promise<MediaStream>((resolve) => { resolveGetUserMedia = resolve; }),
    );
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: getUserMediaMock } });

    const startArgs: unknown[][] = [];
    let ctorCalls = 0;

    class FakeMediaRecorder {
      state: 'inactive' | 'recording' = 'inactive';
      mimeType = 'audio/mp4';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;

      constructor(_stream: MediaStream, opts?: MediaRecorderOptions) {
        ctorCalls++;
        if (ctorCalls === 1 && opts) {
          throw new Error('Unsupported bitrate');
        }
      }

      static isTypeSupported() {
        return true;
      }

      start(...args: unknown[]) {
        startArgs.push(args);
        this.state = 'recording';
      }

      stop() {
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob([new Uint8Array(64)], { type: 'audio/mp4' }) });
        this.onstop?.();
      }
    }

    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);

    // Test 1: cancel while getUserMedia prompt is still pending stops tracks immediately!
    const recCancel = new VoiceRecorder();
    const pendingStart = recCancel.start({ skipDecode: true });
    recCancel.cancel();
    resolveGetUserMedia(fakeStream);
    await expect(pendingStart).rejects.toThrow(/cancelada/i);
    expect(stopTrack).toHaveBeenCalledTimes(1);

    // Test 2: fallback ctor + start() called with ZERO timeslice arguments
    vi.stubGlobal('navigator', {
      mediaDevices: { getUserMedia: vi.fn().mockResolvedValue(fakeStream) },
    });
    const rec = new VoiceRecorder();
    await rec.start({ skipDecode: true });
    expect(ctorCalls).toBe(2); // 1st threw with options, 2nd succeeded without options
    expect(startArgs[0]).toEqual([]); // NO timeslice argument!

    const take = await rec.stop();
    expect(take.blob.size).toBe(64);
    expect(stopTrack).toHaveBeenCalledTimes(2);
  });

  it('rejects 0-byte recorded blobs cleanly', async () => {
    const fakeStream = { getTracks: () => [{ stop: vi.fn() }] } as unknown as MediaStream;
    vi.stubGlobal('navigator', {
      mediaDevices: { getUserMedia: vi.fn().mockResolvedValue(fakeStream) },
    });

    class EmptyBlobRecorder {
      state: 'inactive' | 'recording' = 'inactive';
      mimeType = 'audio/webm';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      static isTypeSupported() {
        return false;
      }
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.onstop?.();
      }
    }
    vi.stubGlobal('MediaRecorder', EmptyBlobRecorder);

    const rec = new VoiceRecorder();
    await rec.start({ skipDecode: true });
    await expect(rec.stop()).rejects.toThrow(/0 bytes/i);
  });
});
