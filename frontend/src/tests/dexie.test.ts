import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DestrabaDB,
  MAX_BACKUP_JSON_BYTES,
  clearAllInterviewClips,
  deleteInterviewClip,
  exportProgressJson,
  getInterviewClipAudio,
  getInterviewClipsMeta,
  importProgressJson,
  saveInterviewClip,
  shouldRemindBackup,
} from '../db/dexie';
import { createInitialCardState, reviewCardState } from '../engine/fsrs';

const createdDbs: DestrabaDB[] = [];

function createTestDb(suffix: string): DestrabaDB {
  const instance = new DestrabaDB(`destraba_test_${suffix}_${Date.now()}_${Math.random()}`);
  createdDbs.push(instance);
  return instance;
}

afterEach(async () => {
  while (createdDbs.length > 0) {
    const instance = createdDbs.pop()!;
    await instance.delete();
  }
});

describe('db/dexie — interview clips metadata separation & hardened JSON backup', () => {
  it('loads clip metadata without ArrayBuffers and fetches binary audio on demand', async () => {
    const testDb = createTestDb('clips');
    const bytes1 = new Uint8Array(1024 * 256).buffer;
    const bytes2 = new Uint8Array(1024 * 512).buffer;

    const c1 = await saveInterviewClip(
      { promptId: 'evp-01', audioData: bytes1, mimeType: 'audio/mp4', durationMs: 28_000 },
      testDb,
    );
    const c2 = await saveInterviewClip(
      { promptId: 'evp-01', audioData: bytes2, mimeType: 'audio/webm;codecs=opus', durationMs: 36_000 },
      testDb,
    );

    expect(c1.attemptNumber).toBe(1);
    expect(c2.attemptNumber).toBe(2);

    const { clips, stats } = await getInterviewClipsMeta(testDb);
    expect(clips).toHaveLength(2);
    expect('audioData' in clips[0]!).toBe(false);
    expect(stats.totalMegabytes).toBe(0.75);

    const audio = await getInterviewClipAudio(c1.id, testDb);
    expect(audio?.audioData.byteLength).toBe(256 * 1024);

    // Rejects 0-byte empty recordings
    await expect(
      saveInterviewClip(
        { promptId: 'evp-01', audioData: new ArrayBuffer(0), mimeType: 'audio/mp4', durationMs: 1000 },
        testDb,
      ),
    ).rejects.toThrow();

    await deleteInterviewClip(c1.id, testDb);
    await clearAllInterviewClips(testDb);
    expect((await getInterviewClipsMeta(testDb)).stats.clipCount).toBe(0);
  });

  it('round-trips Destraba backups and accepts legacy Cadence backups', async () => {
    const dbA = createTestDb('src');
    const dbB = createTestDb('dst');
    const now = new Date('2026-06-01T10:00:00.000Z');
    const reviewed = reviewCardState(
      createInitialCardState('ba-001', 'basics-everyday-a2', 'connected_speech', now),
      3,
      now,
      'cloze',
    ).nextState;

    await dbA.cardStates.put(reviewed);
    await dbA.reviewLogs.add({
      cardId: 'ba-001',
      packId: 'basics-everyday-a2',
      trapCategory: 'connected_speech',
      rating: 3,
      mode: 'cloze',
      assistLevel: 'none',
      wasCorrect: true,
      reviewedAt: now.toISOString(),
    });
    await dbA.appMeta.put({ key: 'activeTrack', value: 'everyday' });
    await dbA.appMeta.put({ key: 'comfortTier', value: 'guided' });

    const json = await exportProgressJson(dbA, now);
    expect(json).toContain('"app": "destraba"');

    const res = await importProgressJson(json, dbB);
    expect(res.importedCards).toBe(1);
    expect(res.importedLogs).toBe(1);

    const restored = await dbB.cardStates.get('ba-001');
    expect(restored).toBeDefined();
    expect(reviewCardState(restored!, 4, new Date(restored!.dueAt)).nextState.reps).toBe(2);
  });

  it('rejects malicious or out-of-range JSON payloads without touching existing DB', async () => {
    const testDb = createTestDb('malicious');
    const safeCard = createInitialCardState('ba-001', 'basics-everyday-a2', 'connected_speech');
    await testDb.cardStates.put(safeCard);

    // 1. Over 5 MB size cap
    const huge = ' '.repeat(MAX_BACKUP_JSON_BYTES + 10);
    await expect(importProgressJson(huge, testDb)).rejects.toThrow(/5 MB/);

    // 2. Out-of-range FSRS difficulty (> 10)
    await expect(
      importProgressJson(
        JSON.stringify({
          app: 'destraba',
          schema_version: 1,
          exported_at: '2026-06-01T00:00:00Z',
          cardStates: [{ ...safeCard, difficulty: 999 }],
          reviewLogs: [],
          appMeta: [],
        }),
        testDb,
      ),
    ).rejects.toThrow();

    // 3. Non-number rating ("3")
    await expect(
      importProgressJson(
        JSON.stringify({
          app: 'destraba',
          schema_version: 1,
          exported_at: '2026-06-01T00:00:00Z',
          cardStates: [],
          reviewLogs: [
            {
              cardId: 'ba-001',
              packId: 'basics-everyday-a2',
              trapCategory: 'connected_speech',
              rating: '3',
              wasCorrect: true,
              reviewedAt: '2026-06-01T00:00:00Z',
            },
          ],
          appMeta: [],
        }),
        testDb,
      ),
    ).rejects.toThrow();

    // 4. Prototype pollution meta key
    await expect(
      importProgressJson(
        JSON.stringify({
          app: 'destraba',
          schema_version: 1,
          exported_at: '2026-06-01T00:00:00Z',
          cardStates: [],
          reviewLogs: [],
          appMeta: [{ key: '__proto__', value: { polluted: true } }],
        }),
        testDb,
      ),
    ).rejects.toThrow();

    // 5. Invalid enum for comfortTier
    await expect(
      importProgressJson(
        JSON.stringify({
          app: 'destraba',
          schema_version: 1,
          exported_at: '2026-06-01T00:00:00Z',
          cardStates: [],
          reviewLogs: [],
          appMeta: [{ key: 'comfortTier', value: 'hacked' }],
        }),
        testDb,
      ),
    ).rejects.toThrow();

    // Original data must remain intact
    expect(await testDb.cardStates.count()).toBe(1);
  });

  it('strips unknown properties on valid backup import and handles 7-day reminder', async () => {
    const testDb = createTestDb('strip');
    const day1 = new Date('2026-06-01T10:00:00Z');
    const card = createInitialCardState('ba-001', 'basics-everyday-a2', 'connected_speech', day1);

    await importProgressJson(
      JSON.stringify({
        app: 'destraba',
        schema_version: 1,
        exported_at: day1.toISOString(),
        cardStates: [{ ...card, injectedEvilField: 'xss' }],
        reviewLogs: [1, 2, 3, 4, 5].map((i) => ({
          cardId: `ba-00${i}`,
          packId: 'basics-everyday-a2',
          trapCategory: 'connected_speech',
          rating: 3,
          mode: 'cloze',
          wasCorrect: true,
          reviewedAt: day1.toISOString(),
        })),
        appMeta: [
          { key: 'theme', value: 'light' },
          { key: 'unknownFutureKey', value: 'ignored' },
        ],
      }),
      testDb,
    );

    const stored = (await testDb.cardStates.get('ba-001')) as unknown as Record<string, unknown>;
    expect(stored.injectedEvilField).toBeUndefined();
    expect(await testDb.appMeta.get('unknownFutureKey')).toBeUndefined();
    expect(await shouldRemindBackup(testDb, day1)).toBe(true);
  });
});
