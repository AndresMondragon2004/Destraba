import Dexie, { type Table } from 'dexie';
import type { AssistLevel, StoredCardState } from '../engine/fsrs';
import type { DiagnosticSummary, ReviewLogEntry } from '../engine/weakness';
import type { ComfortTier, LearningTrack, TrapCategory } from '../types/content';

export interface InterviewClipRecord {
  id: string;
  promptId: string;
  createdAt: string;
  attemptNumber: number;
  audioData: ArrayBuffer;
  mimeType: string;
  byteSize: number;
  durationMs: number;
  notes?: string;
}

export type InterviewClipMeta = Omit<InterviewClipRecord, 'audioData'>;

export interface AppMetaRecord {
  key: string;
  value: unknown;
}

export class DestrabaDB extends Dexie {
  cardStates!: Table<StoredCardState, string>;
  reviewLogs!: Table<ReviewLogEntry, number>;
  interviewClips!: Table<InterviewClipRecord, string>;
  appMeta!: Table<AppMetaRecord, string>;

  constructor(name = 'destraba_db_v1') {
    super(name);
    this.version(1).stores({
      cardStates: '&cardId, packId, dueAt, state, trapCategory',
      reviewLogs: '++id, cardId, packId, trapCategory, reviewedAt, rating',
      interviewClips: '&id, promptId, createdAt, attemptNumber',
      appMeta: '&key',
    });
  }
}

export const db = new DestrabaDB();
// Backwards alias for tests/imports
export { DestrabaDB as CadenceDB };

export async function getMeta<T>(key: string, fallback: T, database: DestrabaDB = db): Promise<T> {
  const row = await database.appMeta.get(key);
  return row ? (row.value as T) : fallback;
}

export async function setMeta<T>(key: string, value: T, database: DestrabaDB = db): Promise<void> {
  await database.appMeta.put({ key, value });
}

export async function saveDiagnosticResult(
  summary: DiagnosticSummary,
  database: DestrabaDB = db,
): Promise<void> {
  const existingMap = await getMeta<Record<string, DiagnosticSummary>>('diagnosticResults', {}, database);
  const updatedMap = { ...existingMap, [summary.challengeSlug]: summary };
  await Promise.all([
    setMeta('diagnosticResult', summary, database),
    setMeta('diagnosticResults', updatedMap, database),
  ]);
}

export async function getDiagnosticResult(
  database: DestrabaDB = db,
): Promise<DiagnosticSummary | null> {
  return getMeta<DiagnosticSummary | null>('diagnosticResult', null, database);
}

export async function getAllDiagnosticResults(
  database: DestrabaDB = db,
): Promise<Record<string, DiagnosticSummary>> {
  return getMeta<Record<string, DiagnosticSummary>>('diagnosticResults', {}, database);
}

export async function requestPersistentStorage(): Promise<{
  supported: boolean;
  persisted: boolean;
}> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return { supported: false, persisted: false };
  }
  try {
    const already = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    if (already) return { supported: true, persisted: true };
    const granted = await navigator.storage.persist();
    return { supported: true, persisted: granted };
  } catch {
    return { supported: true, persisted: false };
  }
}

export interface InterviewStorageStats {
  clipCount: number;
  totalBytes: number;
  totalMegabytes: number;
  promptsAttempted: number;
}

/**
 * Loads interview clip metadata WITHOUT keeping binary ArrayBuffers in React state memory.
 */
export async function getInterviewClipsMeta(
  database: DestrabaDB = db,
): Promise<{ clips: InterviewClipMeta[]; stats: InterviewStorageStats }> {
  const clips: InterviewClipMeta[] = [];
  let totalBytes = 0;
  const prompts = new Set<string>();

  await database.interviewClips.orderBy('createdAt').each((rec) => {
    totalBytes += rec.byteSize;
    prompts.add(rec.promptId);
    clips.push({
      id: rec.id,
      promptId: rec.promptId,
      createdAt: rec.createdAt,
      attemptNumber: rec.attemptNumber,
      mimeType: rec.mimeType,
      byteSize: rec.byteSize,
      durationMs: rec.durationMs,
      notes: rec.notes,
    });
  });

  return {
    clips,
    stats: {
      clipCount: clips.length,
      totalBytes,
      totalMegabytes: Number((totalBytes / (1024 * 1024)).toFixed(2)),
      promptsAttempted: prompts.size,
    },
  };
}

export async function getInterviewClipAudio(
  id: string,
  database: DestrabaDB = db,
): Promise<{ audioData: ArrayBuffer; mimeType: string } | null> {
  const rec = await database.interviewClips.get(id);
  if (!rec) return null;
  return { audioData: rec.audioData, mimeType: rec.mimeType };
}

export async function getInterviewStorageStats(
  database: DestrabaDB = db,
): Promise<InterviewStorageStats> {
  const { stats } = await getInterviewClipsMeta(database);
  return stats;
}

export async function saveInterviewClip(
  params: {
    promptId: string;
    audioData: ArrayBuffer;
    mimeType: string;
    durationMs: number;
    notes?: string;
    now?: Date;
  },
  database: DestrabaDB = db,
): Promise<InterviewClipRecord> {
  if (params.audioData.byteLength === 0) {
    throw new Error('No se puede guardar una grabación vacía (0 bytes).');
  }

  const existing = await database.interviewClips
    .where('promptId')
    .equals(params.promptId)
    .toArray();
  const maxAttempt = existing.reduce((max, c) => Math.max(max, c.attemptNumber), 0);
  const now = params.now ?? new Date();
  const record: InterviewClipRecord = {
    id: `${params.promptId}-a${maxAttempt + 1}-${now.getTime()}`,
    promptId: params.promptId,
    createdAt: now.toISOString(),
    attemptNumber: maxAttempt + 1,
    audioData: params.audioData,
    mimeType: params.mimeType || 'audio/webm',
    byteSize: params.audioData.byteLength,
    durationMs: params.durationMs,
    notes: params.notes,
  };
  await database.interviewClips.put(record);
  return record;
}

export async function deleteInterviewClip(id: string, database: DestrabaDB = db): Promise<void> {
  await database.interviewClips.delete(id);
}

export async function clearAllInterviewClips(database: DestrabaDB = db): Promise<void> {
  await database.interviewClips.clear();
}

export interface DestrabaBackupPayload {
  schema_version: 1;
  app: 'destraba' | 'cadence';
  exported_at: string;
  cardStates: StoredCardState[];
  reviewLogs: ReviewLogEntry[];
  appMeta: AppMetaRecord[];
  interviewClipsSummary: Array<{
    id: string;
    promptId: string;
    createdAt: string;
    attemptNumber: number;
    durationMs: number;
  }>;
}

export const MAX_BACKUP_JSON_BYTES = 5 * 1024 * 1024; // 5 MB strict ceiling

const VALID_TRAP_CATEGORIES = new Set<TrapCategory>([
  'prepositions_es_en',
  'phrasal_verbs',
  'connected_speech',
  'tenses_auxiliaries',
  'false_friends',
]);

const VALID_SCHEDULE_STATUSES = new Set(['new', 'learning', 'review']);
const VALID_MODES = new Set(['cloze', 'dictation', 'choices']);
const VALID_ASSIST_LEVELS = new Set<AssistLevel>(['none', 'choices', 'hint', 'revealed']);
const VALID_TRACKS = new Set<LearningTrack>(['foundations', 'everyday', 'tech_remote']);
const VALID_COMFORT_TIERS = new Set<ComfortTier>(['guided', 'assisted', 'pro']);
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isValidIso(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 64 && !Number.isNaN(new Date(value).getTime());
}

function isFiniteInRange(val: unknown, min: number, max: number): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= min && val <= max;
}

function isNonNegativeInt(val: unknown, max = 1_000_000): val is number {
  return typeof val === 'number' && Number.isInteger(val) && val >= 0 && val <= max;
}

function sanitizeDiagnosticSummary(raw: unknown): DiagnosticSummary | null {
  if (raw === null) return null;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (
    !isNonNegativeInt(o.score, 100) ||
    !isNonNegativeInt(o.total, 100) ||
    !isValidIso(o.completedAt) ||
    typeof o.headlineEs !== 'string' ||
    typeof o.diagnosisEs !== 'string' ||
    typeof o.shareText !== 'string' ||
    !Array.isArray(o.answers)
  ) {
    return null;
  }

  const answers = [];
  for (const a of o.answers) {
    if (!a || typeof a !== 'object') return null;
    const rec = a as Record<string, unknown>;
    if (
      typeof rec.cardId !== 'string' ||
      !VALID_TRAP_CATEGORIES.has(rec.trapCategory as TrapCategory) ||
      typeof rec.isCorrect !== 'boolean'
    ) {
      return null;
    }
    answers.push({
      cardId: rec.cardId.slice(0, 64),
      trapCategory: rec.trapCategory as TrapCategory,
      isCorrect: rec.isCorrect,
      ...(typeof rec.isNearMiss === 'boolean' ? { isNearMiss: rec.isNearMiss } : {}),
    });
  }

  const slug =
    o.challengeSlug === 'oido' || o.challengeSlug === 'calcos' || o.challengeSlug === 'tech'
      ? o.challengeSlug
      : 'tech';

  return {
    challengeSlug: slug,
    challengeTitleEs:
      typeof o.challengeTitleEs === 'string' ? o.challengeTitleEs.slice(0, 120) : 'Reto 60s',
    score: o.score,
    total: o.total,
    completedAt: o.completedAt,
    archetypeTitleEs:
      typeof o.archetypeTitleEs === 'string' ? o.archetypeTitleEs.slice(0, 80) : 'Oído en progreso',
    emojiStrip:
      typeof o.emojiStrip === 'string'
        ? o.emojiStrip.slice(0, 40)
        : answers.map((a) => (a.isCorrect ? '🟢' : '🔴')).join(''),
    weakCategories: Array.isArray(o.weakCategories)
      ? (o.weakCategories.filter((c) => VALID_TRAP_CATEGORIES.has(c as TrapCategory)) as TrapCategory[])
      : [],
    strongCategories: Array.isArray(o.strongCategories)
      ? (o.strongCategories.filter((c) => VALID_TRAP_CATEGORIES.has(c as TrapCategory)) as TrapCategory[])
      : [],
    headlineEs: o.headlineEs.slice(0, 180),
    diagnosisEs: o.diagnosisEs.slice(0, 400),
    shareText: o.shareText.slice(0, 500),
    answers,
  };
}

function sanitizeMetaEntry(raw: unknown): AppMetaRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Metadato inválido en el respaldo.');
  }
  const obj = raw as Record<string, unknown>;
  const key = obj.key;
  const val = obj.value;
  if (typeof key !== 'string' || FORBIDDEN_KEYS.has(key)) {
    throw new Error('Clave de metadato prohibida o inválida en el respaldo.');
  }

  switch (key) {
    case 'theme':
      if (val !== 'dark' && val !== 'light') throw new Error('Valor inválido para theme.');
      return { key, value: val };
    case 'preferredMode':
      if (val !== 'cloze' && val !== 'dictation') {
        throw new Error('Valor inválido para preferredMode.');
      }
      return { key, value: val };
    case 'lastExportAt':
      if (val !== null && !isValidIso(val)) throw new Error('Valor inválido para lastExportAt.');
      return { key, value: val };
    case 'activeTrack':
      if (!VALID_TRACKS.has(val as LearningTrack)) throw new Error('Valor inválido para activeTrack.');
      return { key, value: val };
    case 'comfortTier':
      if (!VALID_COMFORT_TIERS.has(val as ComfortTier)) {
        throw new Error('Valor inválido para comfortTier.');
      }
      return { key, value: val };
    case 'onboardingDone':
    case 'classicRatings':
    case 'showTechnicalLabels':
    case 'soundEffectsEnabled':
      if (typeof val !== 'boolean') throw new Error(`Valor inválido para ${key}.`);
      return { key, value: val };
    case 'diagnosticResult': {
      const cleaned = sanitizeDiagnosticSummary(val);
      if (val !== null && !cleaned) throw new Error('diagnosticResult corrupto en el respaldo.');
      return { key, value: cleaned };
    }
    case 'diagnosticResults': {
      if (!val || typeof val !== 'object' || Array.isArray(val)) {
        throw new Error('diagnosticResults corrupto en el respaldo.');
      }
      const cleanMap: Record<string, DiagnosticSummary> = {};
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        if (FORBIDDEN_KEYS.has(k)) continue;
        if (k === 'oido' || k === 'calcos' || k === 'tech') {
          const cleaned = sanitizeDiagnosticSummary(v);
          if (cleaned) cleanMap[k] = cleaned;
        }
      }
      return { key, value: cleanMap };
    }
    default:
      // Strip unknown/unrecognized metadata keys safely
      return null;
  }
}

export function validateBackupPayload(raw: unknown): DestrabaBackupPayload {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('El archivo JSON no contiene un objeto de respaldo válido.');
  }
  const obj = raw as Record<string, unknown>;
  if ((obj.app !== 'destraba' && obj.app !== 'cadence') || obj.schema_version !== 1) {
    throw new Error('Formato incompatible: se esperaba un respaldo de Destraba v1.');
  }
  if (!isValidIso(obj.exported_at)) {
    throw new Error('Campo exported_at inválido.');
  }
  if (
    !Array.isArray(obj.cardStates) ||
    !Array.isArray(obj.reviewLogs) ||
    !Array.isArray(obj.appMeta)
  ) {
    throw new Error('Faltan colecciones obligatorias (cardStates, reviewLogs o appMeta).');
  }

  const sanitizedCards: StoredCardState[] = [];
  for (const card of obj.cardStates) {
    if (!card || typeof card !== 'object' || Array.isArray(card)) {
      throw new Error('cardState corrupto.');
    }
    const c = card as Record<string, unknown>;
    if (
      typeof c.cardId !== 'string' ||
      c.cardId.length === 0 ||
      c.cardId.length > 64 ||
      typeof c.packId !== 'string' ||
      c.packId.length === 0 ||
      c.packId.length > 64 ||
      !VALID_TRAP_CATEGORIES.has(c.trapCategory as TrapCategory) ||
      !isFiniteInRange(c.stability, 0, 100_000) ||
      !isFiniteInRange(c.difficulty, 0, 10) ||
      !isNonNegativeInt(c.state, 3) ||
      typeof c.scheduleStatus !== 'string' ||
      !VALID_SCHEDULE_STATUSES.has(c.scheduleStatus) ||
      !isValidIso(c.dueAt) ||
      (c.lastReviewAt !== null && !isValidIso(c.lastReviewAt)) ||
      !isNonNegativeInt(c.reps, 100_000) ||
      !isNonNegativeInt(c.lapses, 100_000) ||
      !isFiniteInRange(c.scheduledDays, 0, 100_000) ||
      !isNonNegativeInt(c.learningStep, 100)
    ) {
      throw new Error(`Tarjeta FSRS inválida en el respaldo (${String(c.cardId ?? 'desconocida')}).`);
    }

    const cleanCard: StoredCardState = {
      cardId: c.cardId,
      packId: c.packId,
      trapCategory: c.trapCategory as TrapCategory,
      stability: c.stability,
      difficulty: c.difficulty,
      state: c.state,
      scheduleStatus: c.scheduleStatus as StoredCardState['scheduleStatus'],
      dueAt: c.dueAt,
      lastReviewAt: c.lastReviewAt as string | null,
      reps: c.reps,
      lapses: c.lapses,
      scheduledDays: c.scheduledDays,
      learningStep: c.learningStep,
    };
    if (typeof c.lastMode === 'string' && VALID_MODES.has(c.lastMode)) {
      cleanCard.lastMode = c.lastMode as StoredCardState['lastMode'];
    }
    sanitizedCards.push(cleanCard);
  }

  const sanitizedLogs: ReviewLogEntry[] = [];
  for (const log of obj.reviewLogs) {
    if (!log || typeof log !== 'object' || Array.isArray(log)) {
      throw new Error('reviewLog corrupto.');
    }
    const l = log as Record<string, unknown>;
    if (
      typeof l.cardId !== 'string' ||
      l.cardId.length === 0 ||
      l.cardId.length > 64 ||
      typeof l.packId !== 'string' ||
      l.packId.length === 0 ||
      l.packId.length > 64 ||
      !VALID_TRAP_CATEGORIES.has(l.trapCategory as TrapCategory) ||
      typeof l.rating !== 'number' ||
      !Number.isInteger(l.rating) ||
      l.rating < 1 ||
      l.rating > 4 ||
      typeof l.wasCorrect !== 'boolean' ||
      !isValidIso(l.reviewedAt)
    ) {
      throw new Error('Registro de repaso inválido en el respaldo.');
    }

    const mode =
      typeof l.mode === 'string' && VALID_MODES.has(l.mode)
        ? (l.mode as ReviewLogEntry['mode'])
        : 'cloze';
    const cleanLog: ReviewLogEntry = {
      cardId: l.cardId,
      packId: l.packId,
      trapCategory: l.trapCategory as TrapCategory,
      rating: l.rating as ReviewLogEntry['rating'],
      mode,
      wasCorrect: l.wasCorrect,
      reviewedAt: l.reviewedAt,
    };
    if (typeof l.assistLevel === 'string' && VALID_ASSIST_LEVELS.has(l.assistLevel as AssistLevel)) {
      cleanLog.assistLevel = l.assistLevel as AssistLevel;
    }
    sanitizedLogs.push(cleanLog);
  }

  const sanitizedMeta: AppMetaRecord[] = [];
  for (const meta of obj.appMeta) {
    const cleaned = sanitizeMetaEntry(meta);
    if (cleaned) sanitizedMeta.push(cleaned);
  }

  return {
    schema_version: 1,
    app: obj.app,
    exported_at: obj.exported_at,
    cardStates: sanitizedCards,
    reviewLogs: sanitizedLogs,
    appMeta: sanitizedMeta,
    interviewClipsSummary: [],
  };
}

export async function exportProgressJson(
  database: DestrabaDB = db,
  now: Date = new Date(),
): Promise<string> {
  const [cardStates, reviewLogs, appMeta, clipsInfo] = await Promise.all([
    database.cardStates.toArray(),
    database.reviewLogs.toArray(),
    database.appMeta.toArray(),
    getInterviewClipsMeta(database),
  ]);

  const exportedAt = now.toISOString();
  await setMeta('lastExportAt', exportedAt, database);

  const payload: DestrabaBackupPayload = {
    schema_version: 1,
    app: 'destraba',
    exported_at: exportedAt,
    cardStates,
    reviewLogs,
    appMeta: [
      ...appMeta.filter((m) => m.key !== 'lastExportAt'),
      { key: 'lastExportAt', value: exportedAt },
    ],
    interviewClipsSummary: clipsInfo.clips.map((c) => ({
      id: c.id,
      promptId: c.promptId,
      createdAt: c.createdAt,
      attemptNumber: c.attemptNumber,
      durationMs: c.durationMs,
    })),
  };

  return JSON.stringify(payload, null, 2);
}

export async function importProgressJson(
  rawJson: string,
  database: DestrabaDB = db,
): Promise<{ importedCards: number; importedLogs: number }> {
  if (new TextEncoder().encode(rawJson).byteLength > MAX_BACKUP_JSON_BYTES) {
    throw new Error('El archivo de respaldo supera el límite máximo permitido (5 MB).');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('El archivo no es un JSON válido.');
  }

  const payload = validateBackupPayload(parsed);

  await database.transaction(
    'rw',
    database.cardStates,
    database.reviewLogs,
    database.appMeta,
    async () => {
      await database.cardStates.clear();
      await database.reviewLogs.clear();
      await database.appMeta.clear();

      if (payload.cardStates.length > 0) {
        await database.cardStates.bulkPut(payload.cardStates);
      }
      if (payload.reviewLogs.length > 0) {
        const sanitizedLogs = payload.reviewLogs.map(({ id: _ignored, ...rest }) => rest);
        await database.reviewLogs.bulkAdd(sanitizedLogs);
      }
      if (payload.appMeta.length > 0) {
        await database.appMeta.bulkPut(payload.appMeta);
      }
    },
  );

  return {
    importedCards: payload.cardStates.length,
    importedLogs: payload.reviewLogs.length,
  };
}

export async function shouldRemindBackup(
  database: DestrabaDB = db,
  now: Date = new Date(),
): Promise<boolean> {
  const reviewCount = await database.reviewLogs.count();
  if (reviewCount < 5) return false;
  const lastExportAt = await getMeta<string | null>('lastExportAt', null, database);
  if (!lastExportAt) return true;
  const elapsedDays = (now.getTime() - new Date(lastExportAt).getTime()) / 86_400_000;
  return elapsedDays >= 7;
}
