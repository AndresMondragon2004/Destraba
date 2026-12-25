import { AUDIO_CACHE_NAME, isValidAudioResponse } from './offlineCache';

export interface PlayResult {
  completed: boolean;
  cancelled: boolean;
}

export interface AudioProgressState {
  url: string | null;
  progress: number; // 0..1
  currentTime: number;
  duration: number;
  playing: boolean;
}

const IDLE_PROGRESS: AudioProgressState = {
  url: null,
  progress: 0,
  currentTime: 0,
  duration: 0,
  playing: false,
};

/**
 * Hardened HTMLAudio playback controller for iOS Safari, Android, and Desktop.
 *
 * Fixes:
 * - stop() ALWAYS settles any pending play() Promise (never leaves UI stuck on "Escuchando...").
 * - Monotonic playback sequence token prevents stale callbacks from clobbering newer playback.
 * - currentUrl resets on error so subsequent retries reload cleanly.
 * - preload() uses deduplicated fetch() + Cache API with strict audio/* Content-Type check
 *   (no loose `new Audio()` elements that fire non-cacheable 206 partial requests).
 */
export class DestrabaAudioPlayer {
  private audio: HTMLAudioElement | null = null;
  private currentUrl: string | null = null;
  private playSeq = 0;
  private pendingCancel: (() => void) | null = null;
  private preloadedUrls = new Set<string>();
  private inFlightPreloads = new Set<string>();
  private progressListeners = new Set<(state: AudioProgressState) => void>();
  private rafId: number | null = null;
  private activePlaybackUrl: string | null = null;

  subscribeProgress(listener: (state: AudioProgressState) => void): () => void {
    this.progressListeners.add(listener);
    listener(this.readProgressSnapshot());
    return () => {
      this.progressListeners.delete(listener);
    };
  }

  private readProgressSnapshot(): AudioProgressState {
    if (!this.audio || !this.activePlaybackUrl) return IDLE_PROGRESS;
    const duration = Number.isFinite(this.audio.duration) && this.audio.duration > 0 ? this.audio.duration : 0;
    const currentTime = Number.isFinite(this.audio.currentTime) ? this.audio.currentTime : 0;
    const progress = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
    return {
      url: this.activePlaybackUrl,
      progress,
      currentTime,
      duration,
      playing: true,
    };
  }

  private emitProgress(state: AudioProgressState): void {
    for (const listener of this.progressListeners) {
      listener(state);
    }
  }

  private startProgressLoop(): void {
    this.stopProgressLoop();
    const tick = () => {
      if (!this.activePlaybackUrl) {
        this.rafId = null;
        return;
      }
      this.emitProgress(this.readProgressSnapshot());
      if (typeof requestAnimationFrame === 'function') {
        this.rafId = requestAnimationFrame(tick);
      }
    };
    this.emitProgress(this.readProgressSnapshot());
    if (typeof requestAnimationFrame === 'function') {
      this.rafId = requestAnimationFrame(tick);
    }
  }

  private stopProgressLoop(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = null;
  }

  private ensureAudio(): HTMLAudioElement {
    if (!this.audio) {
      this.audio = new Audio();
      this.audio.preload = 'auto';
    }
    return this.audio;
  }

  get currentToken(): number {
    return this.playSeq;
  }

  async play(url: string): Promise<PlayResult> {
    const audio = this.ensureAudio();
    this.stop();

    const token = ++this.playSeq;

    return new Promise<PlayResult>((resolve, reject) => {
      let settled = false;

      const finish = (outcome: PlayResult) => {
        if (settled) return;
        settled = true;
        audio.onended = null;
        audio.onerror = null;
        if (this.pendingCancel === cancelThis) {
          this.pendingCancel = null;
        }
        if (token === this.playSeq) {
          this.activePlaybackUrl = null;
          this.stopProgressLoop();
          this.emitProgress(
            outcome.completed
              ? { url, progress: 1, currentTime: 0, duration: 0, playing: false }
              : IDLE_PROGRESS,
          );
        }
        resolve(outcome);
      };

      const fail = (err: unknown) => {
        if (settled) return;
        settled = true;
        audio.onended = null;
        audio.onerror = null;
        this.currentUrl = null;
        if (this.pendingCancel === cancelThis) {
          this.pendingCancel = null;
        }
        if (token === this.playSeq) {
          this.activePlaybackUrl = null;
          this.stopProgressLoop();
          this.emitProgress(IDLE_PROGRESS);
        }
        reject(err);
      };

      const cancelThis = () => finish({ completed: false, cancelled: true });
      this.pendingCancel = cancelThis;

      audio.onended = () => {
        if (token !== this.playSeq) {
          finish({ completed: false, cancelled: true });
          return;
        }
        finish({ completed: true, cancelled: false });
      };

      audio.onerror = () => {
        if (token !== this.playSeq) {
          finish({ completed: false, cancelled: true });
          return;
        }
        fail(new Error(`No se pudo reproducir el audio: ${url}`));
      };

      if (this.currentUrl !== url) {
        audio.src = url;
        this.currentUrl = url;
      }

      try {
        audio.currentTime = 0;
      } catch {
        // Ignore InvalidStateError before media metadata is ready
      }

      this.activePlaybackUrl = url;
      this.startProgressLoop();

      const playPromise = audio.play();
      if (playPromise) {
        playPromise.catch((err: unknown) => {
          if (token !== this.playSeq) {
            finish({ completed: false, cancelled: true });
            return;
          }
          if (err instanceof DOMException && err.name === 'AbortError') {
            finish({ completed: false, cancelled: true });
            return;
          }
          fail(err);
        });
      }
    });
  }

  /**
   * 1-tap "Lento -> Rápido" unlock sequence: plays slow audio, pauses 350ms, then plays normal.
   * Stops cleanly if interrupted mid-sequence.
   */
  async playSlowThenFast(
    slowUrl: string,
    normalUrl: string,
    pauseMs = 350,
    onPhase?: (phase: 'slow' | 'normal') => void,
  ): Promise<PlayResult> {
    onPhase?.('slow');
    const first = await this.play(slowUrl);
    if (!first.completed || first.cancelled) return first;

    const seqAfterSlow = this.playSeq;
    await new Promise<void>((r) => setTimeout(r, pauseMs));
    if (this.playSeq !== seqAfterSlow) {
      return { completed: false, cancelled: true };
    }

    onPhase?.('normal');
    return this.play(normalUrl);
  }

  stop(): void {
    this.playSeq++;
    this.activePlaybackUrl = null;
    this.stopProgressLoop();
    const cancel = this.pendingCancel;
    this.pendingCancel = null;
    if (cancel) cancel();
    this.emitProgress(IDLE_PROGRESS);

    if (!this.audio) return;
    this.audio.onended = null;
    this.audio.onerror = null;
    try {
      this.audio.pause();
    } catch {
      // Ignore pause errors
    }
    try {
      this.audio.currentTime = 0;
    } catch {
      // Ignore seek errors before metadata loads
    }
  }

  /**
   * Deduplicated background audio warming into Cache Storage.
   * Fetches full 200 responses and validates `audio/*` Content-Type so SPA HTML is never cached.
   */
  async preload(urls: readonly string[]): Promise<void> {
    if (typeof fetch !== 'function') return;

    const hasCacheApi = typeof window !== 'undefined' && 'caches' in window;
    const cache = hasCacheApi ? await caches.open(AUDIO_CACHE_NAME).catch(() => null) : null;

    await Promise.all(
      urls.map(async (url) => {
        if (!url || this.preloadedUrls.has(url) || this.inFlightPreloads.has(url)) return;
        this.inFlightPreloads.add(url);
        try {
          if (cache) {
            const existing = await cache.match(url);
            if (existing) {
              this.preloadedUrls.add(url);
              return;
            }
          }
          const res = await fetch(url);
          if (!isValidAudioResponse(res)) return;
          if (cache) {
            await cache.put(url, res);
          }
          this.preloadedUrls.add(url);
        } catch {
          // Silent best-effort prefetch
        } finally {
          this.inFlightPreloads.delete(url);
        }
      }),
    );
  }

  resetPreloadRegistry(): void {
    this.preloadedUrls.clear();
    this.inFlightPreloads.clear();
  }
}

export const audioPlayer = new DestrabaAudioPlayer();
