import type { PackManifest, PackManifestEntry } from '../types/content';

export const AUDIO_CACHE_NAME = 'destraba-audio-v1';
export const PACKS_CACHE_NAME = 'destraba-packs-v1';

export interface OfflineProgress {
  completed: number;
  total: number;
  failed: number;
}

export function formatBytesMb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0.0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb < 0.1) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${mb.toFixed(1)} MB`;
}

export function isValidAudioResponse(res: Response): boolean {
  if (!res.ok) return false;
  const ct = (res.headers.get('content-type') ?? '').toLowerCase();
  return ct.startsWith('audio/');
}

export function isValidJsonResponse(res: Response): boolean {
  if (!res.ok) return false;
  const ct = (res.headers.get('content-type') ?? '').toLowerCase();
  return ct.includes('application/json') || ct.includes('text/json');
}

export async function getCachedAudioCount(urls: readonly string[]): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window) || urls.length === 0) return 0;
  try {
    const cache = await caches.open(AUDIO_CACHE_NAME);
    const keys = await cache.keys();
    const cachedPaths = new Set(
      keys.map((req) => {
        try {
          return new URL(req.url).pathname;
        } catch {
          return req.url;
        }
      }),
    );
    let hits = 0;
    for (const url of urls) {
      if (cachedPaths.has(url)) hits++;
    }
    return hits;
  } catch {
    return 0;
  }
}

export async function getPackCachedStatus(
  entry: Pick<PackManifestEntry, 'audio_urls'>,
): Promise<{ cached: number; total: number; isComplete: boolean }> {
  const total = entry.audio_urls.length;
  const cached = await getCachedAudioCount(entry.audio_urls);
  return { cached, total, isComplete: total > 0 && cached >= total };
}

/**
 * Explicitly warms Cache Storage with validated JSON and MP3 audio responses for airplane mode.
 * Validates Content-Type before writing to cache so SPA index.html fallbacks can never poison cache.
 */
export async function downloadUrlsForOffline(
  jsonUrls: readonly string[],
  audioUrls: readonly string[],
  onProgress?: (progress: OfflineProgress) => void,
  signal?: AbortSignal,
): Promise<OfflineProgress> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    throw new Error('Este navegador no soporta almacenamiento en caché offline.');
  }

  const [packCache, audioCache] = await Promise.all([
    caches.open(PACKS_CACHE_NAME),
    caches.open(AUDIO_CACHE_NAME),
  ]);

  const total = jsonUrls.length + audioUrls.length;
  let completed = 0;
  let failed = 0;

  const notify = () => onProgress?.({ completed, total, failed });
  notify();

  const fetchAndPut = async (
    cache: Cache,
    url: string,
    validator: (res: Response) => boolean,
  ) => {
    if (signal?.aborted) return;
    try {
      const existing = await cache.match(url);
      if (!existing) {
        const res = await fetch(url, { signal });
        if (!validator(res)) {
          throw new Error(`Invalid response for ${url}: HTTP ${res.status}`);
        }
        await cache.put(url, res);
      }
    } catch {
      if (!signal?.aborted) failed++;
    } finally {
      completed++;
      notify();
    }
  };

  for (const url of jsonUrls) {
    if (signal?.aborted) break;
    await fetchAndPut(packCache, url, isValidJsonResponse);
  }

  const BATCH_SIZE = 6;
  for (let i = 0; i < audioUrls.length; i += BATCH_SIZE) {
    if (signal?.aborted) break;
    const batch = audioUrls.slice(i, i + BATCH_SIZE);
    await Promise.all(batch.map((url) => fetchAndPut(audioCache, url, isValidAudioResponse)));
  }

  return { completed, total, failed };
}

export async function downloadPackForOffline(
  entry: Pick<PackManifestEntry, 'url' | 'audio_urls'>,
  onProgress?: (progress: OfflineProgress) => void,
  signal?: AbortSignal,
): Promise<OfflineProgress> {
  return downloadUrlsForOffline([entry.url], entry.audio_urls, onProgress, signal);
}

export async function removePackFromOffline(
  entry: Pick<PackManifestEntry, 'audio_urls'>,
): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window)) return 0;
  const audioCache = await caches.open(AUDIO_CACHE_NAME);
  let removed = 0;
  for (const url of entry.audio_urls) {
    const deleted = await audioCache.delete(url);
    if (deleted) removed++;
  }
  return removed;
}

export function collectAllOfflineUrls(manifest: PackManifest): {
  jsonUrls: string[];
  audioUrls: string[];
  totalBytes: number;
} {
  const jsonUrls = [
    '/packs/manifest.json',
    ...manifest.packs.map((p) => p.url),
    manifest.interview_prompts.url,
  ];
  const audioUrls = [
    ...manifest.packs.flatMap((p) => p.audio_urls),
    ...manifest.interview_prompts.audio_urls,
  ];
  return {
    jsonUrls,
    audioUrls,
    totalBytes: manifest.total_audio_bytes,
  };
}
