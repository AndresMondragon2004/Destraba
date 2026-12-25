import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadAllContent } from '../engine/contentLoader';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('engine/contentLoader — offline-resilient Promise.allSettled loading', () => {
  it('loads cached packs without crashing when uncached packs fail offline', async () => {
    const manifest = {
      spec_version: '1.1',
      total_cards: 2,
      total_interview_prompts: 0,
      total_audio_files: 4,
      total_audio_bytes: 40000,
      packs: [
        {
          pack_id: 'basics-everyday-a2',
          title: 'Basics',
          title_es: 'Básico',
          description_es: 'Desc',
          audience: 'general',
          track: 'foundations',
          cefr_range: ['A2', 'B1'],
          card_count: 1,
          url: '/packs/basics-everyday-a2.json',
          audio_urls: [],
          audio_bytes: 20000,
        },
        {
          pack_id: 'remote-standups',
          title: 'Standups',
          title_es: 'Standups',
          description_es: 'Desc',
          audience: 'tech_remote',
          track: 'tech_remote',
          cefr_range: ['B1', 'C1'],
          card_count: 1,
          url: '/packs/remote-standups.json',
          audio_urls: [],
          audio_bytes: 20000,
        },
      ],
      interview_prompts: {
        pack_id: 'interview-sim-15',
        count: 0,
        url: '/packs/interview_prompts.json',
        audio_urls: [],
        audio_bytes: 0,
      },
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url === '/packs/manifest.json') {
          return new Response(JSON.stringify(manifest), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (url === '/packs/basics-everyday-a2.json') {
          return new Response(JSON.stringify({ pack_id: 'basics-everyday-a2', cards: [] }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        // Simulate offline failure for uncached packs & interview prompts
        throw new TypeError('Failed to fetch');
      }),
    );

    const loaded = await loadAllContent();
    expect(loaded.packs.has('basics-everyday-a2')).toBe(true);
    expect(loaded.packs.has('remote-standups')).toBe(false);
    expect(loaded.unavailablePackIds.has('remote-standups')).toBe(true);
    expect(loaded.interviewPack).toBeNull();
  });
});
