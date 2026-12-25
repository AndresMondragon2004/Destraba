import { afterEach, describe, expect, it, vi } from 'vitest';
import { DestrabaAudioPlayer } from '../engine/audioPlayer';

afterEach(() => {
  vi.restoreAllMocks();
});

class FakeAudioElement {
  src = '';
  preload = '';
  currentTime = 0;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  paused = true;

  play = vi.fn(() => {
    this.paused = false;
    return Promise.resolve();
  });

  pause = vi.fn(() => {
    this.paused = true;
  });
}

describe('engine/audioPlayer — non-hanging stop, error retry & audio-only preload', () => {
  it('resolves pending play() promise cleanly when stop() is called (never hangs UI)', async () => {
    const fakeAudio = new FakeAudioElement();
    vi.stubGlobal('Audio', function MockAudio() {
      return fakeAudio;
    });

    const player = new DestrabaAudioPlayer();
    const playPromise = player.play('/audio/basics-everyday-a2/ba-001_normal.mp3');

    // Immediately stop before onended fires
    player.stop();
    const result = await playPromise;
    expect(result).toEqual({ completed: false, cancelled: true });
    expect(fakeAudio.pause).toHaveBeenCalled();
  });

  it('resets currentUrl on error so retrying the same URL reloads cleanly', async () => {
    const fakeAudio = new FakeAudioElement();
    vi.stubGlobal('Audio', function MockAudio() {
      return fakeAudio;
    });

    const player = new DestrabaAudioPlayer();
    const p1 = player.play('/audio/test/a.mp3');
    fakeAudio.onerror?.();
    await expect(p1).rejects.toThrow(/No se pudo reproducir/);

    // Second attempt must set src again and complete cleanly
    fakeAudio.src = '';
    const p2 = player.play('/audio/test/a.mp3');
    expect(fakeAudio.src).toBe('/audio/test/a.mp3');
    fakeAudio.onended?.();
    await expect(p2).resolves.toEqual({ completed: true, cancelled: false });
  });

  it('chains playSlowThenFast and cancels cleanly when stop() is invoked mid-sequence', async () => {
    const fakeAudio = new FakeAudioElement();
    vi.stubGlobal('Audio', function MockAudio() {
      return fakeAudio;
    });

    const phases: string[] = [];
    const player = new DestrabaAudioPlayer();
    const seqPromise = player.playSlowThenFast('/audio/slow.mp3', '/audio/fast.mp3', 10, (p) =>
      phases.push(p),
    );
    expect(phases).toEqual(['slow']);
    fakeAudio.onended?.();
    await new Promise((r) => setTimeout(r, 30));
    expect(phases).toEqual(['slow', 'normal']);
    player.stop();
    await expect(seqPromise).resolves.toEqual({ completed: false, cancelled: true });
  });

  it('deduplicates preload fetch() and refuses to cache text/html SPA fallbacks', async () => {
    const stored = new Map<string, Response>();
    const fakeCache = {
      match: vi.fn(async (url: string) => stored.get(url)),
      put: vi.fn(async (url: string, res: Response) => {
        stored.set(url, res);
      }),
    };
    vi.stubGlobal('window', { caches: { open: vi.fn().mockResolvedValue(fakeCache) } });
    vi.stubGlobal('caches', { open: vi.fn().mockResolvedValue(fakeCache) });

    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('missing')) {
        return new Response('<html>SPA fallback</html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        });
      }
      return new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { 'content-type': 'audio/mpeg' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const player = new DestrabaAudioPlayer();
    await player.preload(['/audio/ok.mp3', '/audio/ok.mp3', '/audio/missing.mp3']);

    // Deduplicated: /audio/ok.mp3 fetched once, /audio/missing.mp3 fetched once
    expect(fetchMock).toHaveBeenCalledTimes(2);
    // Only valid audio/mpeg stored in Cache API (text/html rejected!)
    expect(stored.has('/audio/ok.mp3')).toBe(true);
    expect(stored.has('/audio/missing.mp3')).toBe(false);
  });
});
