import type { CadencePack, InterviewPromptsPack, PackManifest } from '../types/content';

export interface LoadedContent {
  manifest: PackManifest;
  packs: Map<string, CadencePack>;
  interviewPack: InterviewPromptsPack | null;
  unavailablePackIds: Set<string>;
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`No se pudo cargar ${url} (HTTP ${res.status})`);
  }
  const ct = (res.headers.get('content-type') ?? '').toLowerCase();
  if (ct && !ct.includes('json')) {
    throw new Error(`Respuesta inesperada al cargar ${url} (${ct})`);
  }
  return (await res.json()) as T;
}

/**
 * Offline-resilient content loader:
 * Uses manifest.json (precached by SW) and loads packs via Promise.allSettled()
 * so uncached packs never block the entire app when opening offline.
 */
export async function loadAllContent(): Promise<LoadedContent> {
  const manifest = await fetchJson<PackManifest>('/packs/manifest.json');

  const [packSettled, interviewSettled] = await Promise.all([
    Promise.allSettled(manifest.packs.map((entry) => fetchJson<CadencePack>(entry.url))),
    Promise.allSettled([fetchJson<InterviewPromptsPack>(manifest.interview_prompts.url)]),
  ]);

  const packs = new Map<string, CadencePack>();
  const unavailablePackIds = new Set<string>();

  manifest.packs.forEach((entry, idx) => {
    const res = packSettled[idx];
    if (res && res.status === 'fulfilled') {
      packs.set(res.value.pack_id, res.value);
    } else {
      unavailablePackIds.add(entry.pack_id);
    }
  });

  const interviewResult = interviewSettled[0];
  const interviewPack =
    interviewResult && interviewResult.status === 'fulfilled' ? interviewResult.value : null;

  return { manifest, packs, interviewPack, unavailablePackIds };
}

export async function loadSinglePack(url: string): Promise<CadencePack> {
  return fetchJson<CadencePack>(url);
}
