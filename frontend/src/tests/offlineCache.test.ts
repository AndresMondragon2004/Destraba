import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  downloadPackForOffline,
  formatBytesMb,
  getPackCachedStatus,
  removePackFromOffline,
} from '../engine/offlineCache';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('engine/offlineCache — per-pack offline download, removal & Content-Type safety', () => {
  it('formats byte counts cleanly into KB / MB', () => {
    expect(formatBytesMb(0)).toBe('0.0 MB');
    expect(formatBytesMb(45 * 1024)).toBe('45 KB');
    expect(formatBytesMb(1.5 * 1024 * 1024)).toBe('1.5 MB');
  });

  it('downloads valid pack JSON + audio MP3s, rejects HTML fallbacks, and removes pack cleanly', async () => {
    const stores = new Map<string, Map<string, Response>>();
    const getStore = (name: string) => {
      let s = stores.get(name);
      if (!s) {
        s = new Map();
        stores.set(name, s);
      }
      return s;
    };

    const cachesMock = {
      open: vi.fn(async (name: string) => {
        const s = getStore(name);
        return {
          match: async (url: string) => s.get(url),
          put: async (url: string, res: Response) => {
            s.set(url, res);
          },
          delete: async (url: string) => s.delete(url),
          keys: async () =>
            Array.from(s.keys()).map((u) => ({ url: `https://destraba.test${u}` }) as Request),
        };
      }),
    };
    vi.stubGlobal('window', { caches: cachesMock });
    vi.stubGlobal('caches', cachesMock);

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('.json')) {
          return new Response('{"pack_id":"p1"}', {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (url.includes('broken')) {
          return new Response('<html>404 SPA</html>', {
            status: 200,
            headers: { 'content-type': 'text/html' },
          });
        }
        return new Response(new Uint8Array(2048), {
          status: 200,
          headers: { 'content-type': 'audio/mpeg' },
        });
      }),
    );

    const entry = {
      url: '/packs/p1.json',
      audio_urls: ['/audio/p1/a_normal.mp3', '/audio/p1/broken_slow.mp3'],
    };

    const res = await downloadPackForOffline(entry);
    expect(res.total).toBe(3);
    expect(res.completed).toBe(3);
    expect(res.failed).toBe(1); // broken_slow returned text/html

    const status = await getPackCachedStatus(entry);
    expect(status.cached).toBe(1);
    expect(status.isComplete).toBe(false);

    const removed = await removePackFromOffline(entry);
    expect(removed).toBe(1);
    expect((await getPackCachedStatus(entry)).cached).toBe(0);
  });
});
