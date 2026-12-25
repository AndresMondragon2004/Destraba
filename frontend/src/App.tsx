import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AudioWaveform,
  Compass,
  Flame,
  Headphones,
  Home,
  Mic,
  Play,
  Settings,
  SlidersHorizontal,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import { DiagnosticQuiz } from './components/DiagnosticQuiz';
import { OnboardingFlow } from './components/OnboardingFlow';
import { RoutesCatalog } from './components/RoutesCatalog';
import { SessionRunner } from './components/SessionRunner';
import { WeaknessRadar } from './components/WeaknessRadar';

const InterviewSimulator = lazy(() =>
  import('./components/InterviewSimulator').then((m) => ({ default: m.InterviewSimulator })),
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal })),
);
import {
  db,
  getAllDiagnosticResults,
  getDiagnosticResult,
  getMeta,
  requestPersistentStorage,
  saveDiagnosticResult,
  setMeta,
  shouldRemindBackup,
} from './db/dexie';
import { loadAllContent, loadSinglePack, type LoadedContent } from './engine/contentLoader';
import {
  buildSessionQueue,
  isCardDue,
  type SessionCardItem,
  type StoredCardState,
} from './engine/fsrs';
import {
  computeStudyStreak,
  computeWeaknessRadar,
  type DiagnosticSummary,
  type ReviewLogEntry,
} from './engine/weakness';
import {
  COMFORT_TIER_META,
  TRACK_META,
  TRAP_CATEGORY_LABELS,
  type CadenceCard,
  type ChallengeSlug,
  type ComfortTier,
  type LearningTrack,
  type PackManifestEntry,
  type TrapCategory,
} from './types/content';

type AppTab = 'today' | 'routes' | 'speak' | 'challenges' | 'session' | 'onboarding';

interface ActiveSessionConfig {
  sessionId: number;
  title: string;
  queue: SessionCardItem[];
  packId?: string;
  packIds?: readonly string[];
  trapCategory?: TrapCategory;
  limit: number;
}

function readDeepLinkChallenge(): ChallengeSlug | null {
  if (typeof window === 'undefined') return null;
  const param = new URLSearchParams(window.location.search).get('reto')?.toLowerCase();
  if (param === 'oido' || param === 'calcos' || param === 'tech') return param;
  return null;
}

interface BootstrapResult {
  loaded: LoadedContent;
  persistInfo: { persisted: boolean; supported: boolean };
}

// Module-level cached bootstrap promise avoids duplicate network fetches under React 19 <StrictMode>
// without freezing initialization when StrictMode cleans up the first effect run.
let cachedBootstrapPromise: Promise<BootstrapResult> | null = null;

function getBootstrapData(): Promise<BootstrapResult> {
  if (!cachedBootstrapPromise) {
    cachedBootstrapPromise = Promise.all([loadAllContent(), requestPersistentStorage()])
      .then(([loaded, persistInfo]) => ({ loaded, persistInfo }))
      .catch((err) => {
        cachedBootstrapPromise = null;
        throw err;
      });
  }
  return cachedBootstrapPromise;
}

export function App() {
  const [content, setContent] = useState<LoadedContent | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<AppTab>('today');
  const [deepLinkChallenge, setDeepLinkChallenge] = useState<ChallengeSlug | null>(() =>
    readDeepLinkChallenge(),
  );

  const [cardStates, setCardStates] = useState<Map<string, StoredCardState>>(new Map());
  const [reviewLogs, setReviewLogs] = useState<ReviewLogEntry[]>([]);
  const [diagnosticSummary, setDiagnosticSummary] = useState<DiagnosticSummary | null>(null);
  const [allDiagnostics, setAllDiagnostics] = useState<Record<string, DiagnosticSummary>>({});
  const [activeTrack, setActiveTrack] = useState<LearningTrack>('foundations');
  const [comfortTier, setComfortTier] = useState<ComfortTier>('guided');
  const [preferredMode, setPreferredMode] = useState<'cloze' | 'dictation'>('cloze');
  const [classicRatings, setClassicRatings] = useState(false);
  const [showTechnicalLabels, setShowTechnicalLabels] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem('destraba_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [storagePersisted, setStoragePersisted] = useState<boolean | null>(null);
  const [backupReminder, setBackupReminder] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [routeQuickPickerOpen, setRouteQuickPickerOpen] = useState(false);
  const [offlineVersion, setOfflineVersion] = useState(0);
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const [activeSession, setActiveSession] = useState<ActiveSessionConfig | null>(null);

  // Guarantees unique SessionRunner keys on restart
  const sessionSeqRef = useRef(0);

  const refreshDbState = useCallback(async () => {
    const [
      statesArr,
      logsArr,
      diag,
      allDiag,
      track,
      tier,
      mode,
      savedTheme,
      classic,
      techLabels,
      onboardingDone,
      remind,
    ] = await Promise.all([
      db.cardStates.toArray(),
      db.reviewLogs.toArray(),
      getDiagnosticResult(db),
      getAllDiagnosticResults(db),
      getMeta<LearningTrack>('activeTrack', 'foundations', db),
      getMeta<ComfortTier>('comfortTier', 'guided', db),
      getMeta<'cloze' | 'dictation'>('preferredMode', 'cloze', db),
      getMeta<'dark' | 'light'>('theme', 'dark', db),
      getMeta<boolean>('classicRatings', false, db),
      getMeta<boolean>('showTechnicalLabels', false, db),
      getMeta<boolean>('onboardingDone', false, db),
      shouldRemindBackup(db),
    ]);

    const map = new Map<string, StoredCardState>();
    for (const st of statesArr) {
      map.set(st.cardId, st);
    }
    setCardStates(map);
    setReviewLogs(logsArr);
    setDiagnosticSummary(diag);
    setAllDiagnostics(allDiag);
    setActiveTrack(track);
    setComfortTier(tier);
    setPreferredMode(mode);
    setTheme(savedTheme);
    setClassicRatings(classic);
    setShowTechnicalLabels(techLabels);
    setBackupReminder(remind);

    try {
      localStorage.setItem('destraba_theme', savedTheme);
    } catch {
      // Ignore storage restrictions
    }

    return { onboardingDone, logsCount: logsArr.length, hasDiag: Boolean(diag) };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'light') {
      root.classList.add('light');
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
      root.classList.remove('light');
    }
    try {
      localStorage.setItem('destraba_theme', theme);
    } catch {
      // Ignore
    }
  }, [theme]);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // StrictMode-safe initialization: reuses the cached module bootstrap promise so dev mode
  // never double-fetches packs AND never freezes on "Preparando Destraba..." after cleanup.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [{ loaded, persistInfo }, dbInfo] = await Promise.all([
          getBootstrapData(),
          refreshDbState(),
        ]);
        if (!active) return;
        setContent(loaded);
        setStoragePersisted(persistInfo.persisted);

        const urlChallenge = readDeepLinkChallenge();
        if (urlChallenge) {
          setDeepLinkChallenge(urlChallenge);
          setTab('challenges');
        } else if (!dbInfo.onboardingDone && dbInfo.logsCount === 0 && !dbInfo.hasDiag) {
          setTab('onboarding');
        } else {
          setTab('today');
        }
      } catch (err) {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Error cargando contenido.');
      }
    })();

    return () => {
      active = false;
    };
  }, [refreshDbState]);

  const studyCardsWithPack = useMemo<Array<{ card: CadenceCard; packId: string }>>(() => {
    if (!content) return [];
    const list: Array<{ card: CadenceCard; packId: string }> = [];
    for (const entry of content.manifest.packs) {
      if (entry.track === 'diagnostic') continue;
      const pack = content.packs.get(entry.pack_id);
      if (!pack) continue;
      for (const card of pack.cards) {
        list.push({ card, packId: pack.pack_id });
      }
    }
    return list;
  }, [content]);

  const activeTrackPackIds = TRACK_META[activeTrack].packIds;

  const activeTrackCards = useMemo(
    () => studyCardsWithPack.filter((item) => activeTrackPackIds.includes(item.packId)),
    [studyCardsWithPack, activeTrackPackIds],
  );

  const dueCountInTrack = useMemo(() => {
    const now = new Date();
    const packSet = new Set(activeTrackPackIds);
    let count = 0;
    for (const st of cardStates.values()) {
      if (packSet.has(st.packId) && isCardDue(st, now)) count++;
    }
    return count;
  }, [cardStates, activeTrackPackIds]);

  const streak = useMemo(() => computeStudyStreak(reviewLogs), [reviewLogs]);

  const radar = useMemo(
    () => computeWeaknessRadar(reviewLogs, diagnosticSummary),
    [reviewLogs, diagnosticSummary],
  );

  const viralChallenges = useMemo(() => {
    if (!content) return [];
    const configs: Array<{ slug: ChallengeSlug; packId: string; badgeEs: string; hookEs: string }> = [
      {
        slug: 'oido',
        packId: 'diagnostic-oido',
        badgeEs: '🎧 Oído Real (A2–B1)',
        hookEs: '¿Entiendes inglés real o solo inglés de escuela?',
      },
      {
        slug: 'calcos',
        packId: 'diagnostic-calcos',
        badgeEs: '🇪🇸→🇺🇸 Trampas Clásicas (A2–B1)',
        hookEs: '5 frases en inglés que casi todos los hispanohablantes decimos mal',
      },
      {
        slug: 'tech',
        packId: 'diagnostic-5',
        badgeEs: '💼 Remoto y Tech (B2–C1)',
        hookEs: '¿Sobrevives a una entrevista técnica remota en inglés?',
      },
    ];
    return configs
      .map((cfg) => {
        const pack = content.packs.get(cfg.packId);
        return pack ? { slug: cfg.slug, pack, badgeEs: cfg.badgeEs, hookEs: cfg.hookEs } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [content]);

  const launchSession = useCallback(
    (opts: {
      title: string;
      packId?: string;
      packIds?: readonly string[];
      trapCategory?: TrapCategory;
      limit?: number;
    }) => {
      const limit = opts.limit ?? 6;
      const queue = buildSessionQueue(studyCardsWithPack, cardStates, {
        packId: opts.packId,
        packIds: opts.packIds,
        trapCategory: opts.trapCategory,
        limit,
      });
      const sessionId = ++sessionSeqRef.current;
      setActiveSession({
        sessionId,
        title: opts.title,
        queue,
        packId: opts.packId,
        packIds: opts.packIds,
        trapCategory: opts.trapCategory,
        limit,
      });
      setTab('session');
    },
    [studyCardsWithPack, cardStates],
  );

  const handleCompleteOnboarding = useCallback(
    async (track: LearningTrack, tier: ComfortTier) => {
      setActiveTrack(track);
      setComfortTier(tier);
      await Promise.all([
        setMeta('activeTrack', track, db),
        setMeta('comfortTier', tier, db),
        setMeta('onboardingDone', true, db),
      ]);
      setTab('today');
    },
    [],
  );

  const handleSelectTrack = useCallback(async (track: LearningTrack) => {
    setActiveTrack(track);
    await Promise.all([setMeta('activeTrack', track, db), setMeta('onboardingDone', true, db)]);
  }, []);

  const handleSelectComfortTier = useCallback(async (tier: ComfortTier) => {
    setComfortTier(tier);
    await Promise.all([setMeta('comfortTier', tier, db), setMeta('onboardingDone', true, db)]);
  }, []);

  const handleCardReviewed = useCallback(
    async (nextState: StoredCardState, log: Omit<ReviewLogEntry, 'id'>) => {
      await db.transaction('rw', db.cardStates, db.reviewLogs, async () => {
        await db.cardStates.put(nextState);
        await db.reviewLogs.add(log);
      });
      await refreshDbState();
    },
    [refreshDbState],
  );

  const handleDiagnosticComplete = useCallback(
    async (summary: DiagnosticSummary) => {
      await saveDiagnosticResult(summary, db);
      await setMeta('onboardingDone', true, db);
      await refreshDbState();
    },
    [refreshDbState],
  );

  const handleRetryLoadPack = useCallback(
    async (entry: PackManifestEntry) => {
      if (!content) return;
      const pack = await loadSinglePack(entry.url);
      setContent((prev) => {
        if (!prev) return prev;
        const nextPacks = new Map(prev.packs);
        nextPacks.set(pack.pack_id, pack);
        const nextUnavailable = new Set(prev.unavailablePackIds);
        nextUnavailable.delete(pack.pack_id);
        return { ...prev, packs: nextPacks, unavailablePackIds: nextUnavailable };
      });
    },
    [content],
  );

  const handleModeChange = useCallback(async (mode: 'cloze' | 'dictation') => {
    setPreferredMode(mode);
    await setMeta('preferredMode', mode, db);
  }, []);

  const handleToggleTheme = useCallback(async () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    await setMeta('theme', next, db);
  }, [theme]);

  const handleToggleClassicRatings = useCallback(async () => {
    const next = !classicRatings;
    setClassicRatings(next);
    await setMeta('classicRatings', next, db);
  }, [classicRatings]);

  const handleToggleTechnicalLabels = useCallback(async () => {
    const next = !showTechnicalLabels;
    setShowTechnicalLabels(next);
    await setMeta('showTechnicalLabels', next, db);
  }, [showTechnicalLabels]);

  if (loadError) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center p-6 text-center">
        <p className="text-lg font-bold text-rose-400">No pudimos cargar los packs de Destraba</p>
        <p className="mt-2 max-w-md text-sm text-slate-400">{loadError}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 min-h-11 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950"
        >
          Reintentar
        </button>
      </div>
    );
  }

  if (!content) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3">
        <AudioWaveform className="h-9 w-9 animate-pulse text-emerald-400" />
        <p className="text-sm text-slate-400">Preparando Destraba...</p>
      </div>
    );
  }

  const studyPackEntries = content.manifest.packs.filter((p) => p.track !== 'diagnostic');
  const trackMeta = TRACK_META[activeTrack];
  const tierMeta = COMFORT_TIER_META[comfortTier];
  const seenInActiveTrack = Array.from(cardStates.values()).filter((st) =>
    activeTrackPackIds.includes(st.packId),
  ).length;

  return (
    <div className="min-h-dvh pb-[calc(5rem+env(safe-area-inset-bottom))] sm:pb-10">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-md light:border-slate-200 light:bg-white/85">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <button
            type="button"
            onClick={() => setTab('today')}
            className="flex items-center gap-2 text-left"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-slate-950 shadow-sm shadow-emerald-500/30">
              <AudioWaveform className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-extrabold tracking-tight text-white light:text-slate-950">
                Destraba
              </span>
              <span className="ml-1.5 hidden text-xs font-medium text-slate-400 sm:inline light:text-slate-600">
                Inglés al Oído
              </span>
            </div>
          </button>

          {/* Desktop 4-Tab Navigation */}
          <nav className="hidden items-center gap-1 sm:flex">
            {(
              [
                { id: 'today', label: 'Hoy', icon: Home },
                { id: 'routes', label: 'Rutas', icon: Compass },
                { id: 'speak', label: 'Hablar', icon: Mic },
                { id: 'challenges', label: 'Retos 60s', icon: Headphones },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (id === 'challenges') setDeepLinkChallenge(null);
                  setTab(id);
                }}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  tab === id
                    ? 'bg-emerald-500/15 text-emerald-300 light:bg-emerald-50 light:text-emerald-700'
                    : 'text-slate-400 hover:bg-slate-800/80 hover:text-slate-200 light:text-slate-600 light:hover:bg-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </nav>

          {/* Right actions */}
          <div className="flex items-center gap-2">
            {isOffline && (
              <span
                title="Sin conexión — funcionando con packs guardados"
                className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-300 light:text-amber-700"
              >
                <WifiOff className="h-3 w-3" />
                Offline
              </span>
            )}

            {streak > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-300 light:bg-emerald-100 light:text-emerald-800">
                <Flame className="h-3.5 w-3.5 text-amber-400" />
                {streak}d
              </span>
            )}

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Ajustes, Offline y Respaldo"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 text-slate-300 hover:bg-slate-800 light:border-slate-200 light:text-slate-700 light:hover:bg-slate-100"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-5xl px-4 pt-4">
        {/* 7-day backup reminder */}
        {backupReminder && tab === 'today' && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 light:bg-amber-50 light:text-amber-900">
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              Llevas varios repasos sin guardar respaldo. Exporta un archivo ligero (&lt;100 KB) para
              proteger tu progreso.
            </span>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="min-h-9 rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-amber-400"
            >
              Exportar ahora
            </button>
          </div>
        )}

        {/* WARM 2-TAP ONBOARDING */}
        {tab === 'onboarding' && (
          <OnboardingFlow
            onComplete={handleCompleteOnboarding}
            onTryChallenge={() => {
              setDeepLinkChallenge('oido');
              setTab('challenges');
            }}
          />
        )}

        {/* TAB: RETOS 60s */}
        {tab === 'challenges' && (
          <DiagnosticQuiz
            challenges={viralChallenges}
            initialSlug={deepLinkChallenge}
            savedResults={allDiagnostics}
            onComplete={handleDiagnosticComplete}
            onStartDaily={() =>
              launchSession({
                title: `5 min · ${trackMeta.shortLabel}`,
                packIds: activeTrackPackIds,
                limit: 6,
              })
            }
            onGoHome={() => setTab('today')}
          />
        )}

        {/* TAB: RUTAS */}
        {tab === 'routes' && (
          <RoutesCatalog
            packs={studyPackEntries}
            unavailablePackIds={content.unavailablePackIds}
            activeTrack={activeTrack}
            cardStates={cardStates}
            offlineVersion={offlineVersion}
            onStartPack={(pack) =>
              launchSession({
                title: pack.title_es,
                packId: pack.pack_id,
                limit: 6,
              })
            }
            onRetryLoadPack={handleRetryLoadPack}
            onSelectTrack={handleSelectTrack}
            onOfflineChanged={() => setOfflineVersion((v) => v + 1)}
          />
        )}

        {/* TAB: HABLAR (Everyday A2-B1 + Tech/Remote Interviews B1-C1) */}
        {tab === 'speak' && (
          <Suspense
            fallback={
              <div className="py-12 text-center text-sm text-slate-400">
                Cargando simulador de voz...
              </div>
            }
          >
            <InterviewSimulator interviewPack={content.interviewPack} activeTrack={activeTrack} />
          </Suspense>
        )}

        {/* ACTIVE SESSION RUNNER */}
        {tab === 'session' && activeSession && (
          <SessionRunner
            key={activeSession.sessionId}
            title={activeSession.title}
            queue={activeSession.queue}
            allTrackCards={studyCardsWithPack.map((x) => x.card)}
            comfortTier={comfortTier}
            initialMode={preferredMode}
            classicRatings={classicRatings}
            showTechnicalLabels={showTechnicalLabels}
            keyboardDisabled={settingsOpen}
            onComfortTierChange={handleSelectComfortTier}
            onModeChange={handleModeChange}
            onCardReviewed={handleCardReviewed}
            onExit={() => setTab('today')}
            onRestartAnother={() =>
              launchSession({
                title: activeSession.title,
                packId: activeSession.packId,
                packIds: activeSession.packIds,
                trapCategory: activeSession.trapCategory,
                limit: activeSession.limit,
              })
            }
          />
        )}

        {/* TAB: HOY (Warm, Route-Filtered Home) */}
        {tab === 'today' && (
          <div className="space-y-6 py-2">
            {/* Quick 1-tap Route & Comfort Tier Pill Bar */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5 light:border-slate-200 light:bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-full bg-emerald-500/15 px-3 py-1 font-semibold text-emerald-300 light:bg-emerald-100 light:text-emerald-800">
                    {trackMeta.emoji} {trackMeta.label}
                  </span>
                  <span className="rounded-full bg-slate-800 px-3 py-1 font-medium text-slate-200 light:bg-slate-100 light:text-slate-700">
                    {tierMeta.emoji} {tierMeta.label}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setRouteQuickPickerOpen((v) => !v)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-700 px-3 text-xs font-medium text-slate-300 hover:bg-slate-800 light:border-slate-300 light:text-slate-700"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  {routeQuickPickerOpen ? 'Cerrar' : 'Cambiar ruta o apoyo'}
                </button>
              </div>

              {routeQuickPickerOpen && (
                <div className="mt-3.5 grid gap-3 border-t border-slate-800 pt-3.5 sm:grid-cols-2 light:border-slate-200">
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-slate-400 uppercase">Ruta activa</p>
                    <div className="flex flex-wrap gap-1.5">
                      {(['foundations', 'everyday', 'tech_remote'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => handleSelectTrack(t)}
                          className={`min-h-10 rounded-xl px-3 text-xs font-semibold transition ${
                            activeTrack === t
                              ? 'bg-emerald-500 text-slate-950'
                              : 'border border-slate-700 text-slate-300 light:border-slate-300 light:text-slate-700'
                          }`}
                        >
                          {TRACK_META[t].emoji} {TRACK_META[t].shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-slate-400 uppercase">Nivel de apoyo</p>
                    <div className="flex flex-wrap gap-1.5">
                      {(['guided', 'assisted', 'pro'] as const).map((tier) => (
                        <button
                          key={tier}
                          type="button"
                          onClick={() => handleSelectComfortTier(tier)}
                          className={`min-h-10 rounded-xl px-3 text-xs font-semibold transition ${
                            comfortTier === tier
                              ? 'bg-emerald-500 text-slate-950'
                              : 'border border-slate-700 text-slate-300 light:border-slate-300 light:text-slate-700'
                          }`}
                        >
                          {COMFORT_TIER_META[tier].emoji} {COMFORT_TIER_META[tier].shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Hero Daily 5-min Action + Speaking Spotlight */}
            <div className="grid gap-4 lg:grid-cols-12">
              <div className="flex flex-col justify-between rounded-3xl border border-emerald-500/30 bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/40 p-6 shadow-xl lg:col-span-7 light:border-emerald-300 light:from-white light:via-white light:to-emerald-50">
                <div>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300 light:text-emerald-700">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>5 minutos al día · Audio Natural y Claro · 100% Gratis</span>
                  </div>
                  <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-white sm:text-3xl light:text-slate-950">
                    Tu entrenamiento de hoy
                  </h1>
                  <p className="mt-2 text-sm text-slate-300 light:text-slate-600">
                    {trackMeta.subtitle}
                  </p>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      launchSession({
                        title: `5 min · ${trackMeta.shortLabel}`,
                        packIds: activeTrackPackIds,
                        limit: 6,
                      })
                    }
                    className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    {dueCountInTrack > 0
                      ? `Repasar ahora (${dueCountInTrack} pendientes)`
                      : 'Empezar sesión (6 frases)'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDeepLinkChallenge(null);
                      setTab('challenges');
                    }}
                    className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-slate-700 px-4 py-3 text-xs font-semibold text-slate-200 hover:bg-slate-800 light:border-slate-300 light:text-slate-700"
                  >
                    <Headphones className="h-4 w-4 text-emerald-400" />
                    Retos de 60s
                  </button>
                </div>

                <div className="mt-5 flex flex-wrap gap-4 border-t border-slate-800/80 pt-4 text-xs text-slate-400 light:border-slate-200">
                  <span>
                    <strong className="text-slate-100 light:text-slate-900">
                      {seenInActiveTrack}
                    </strong>{' '}
                    / {activeTrackCards.length} frases en esta ruta
                  </span>
                  <span>
                    <strong className="text-slate-100 light:text-slate-900">
                      {reviewLogs.length}
                    </strong>{' '}
                    repasos totales
                  </span>
                  <span>
                    <strong className="text-slate-100 light:text-slate-900">{streak}</strong> días de
                    racha
                  </span>
                </div>
              </div>

              {/* Speaking Day 1 vs Day 7 Spotlight */}
              <div className="flex flex-col justify-between rounded-3xl border border-violet-500/30 bg-slate-900/80 p-6 lg:col-span-5 light:border-violet-200 light:bg-white">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/15 px-3 py-1 text-xs font-semibold text-violet-300 light:text-violet-700">
                    <Mic className="h-3.5 w-3.5" />
                    Hablar · Día 1 vs. Día 7
                  </span>
                  <h2 className="mt-3 text-xl font-bold text-white light:text-slate-950">
                    Suelta la lengua sin miedo ni juicios
                  </h2>
                  <p className="mt-2 text-sm text-slate-300 light:text-slate-600">
                    Practica 8 situaciones cotidianas (café, viajes, presentarte) o 15 preguntas de
                    entrevistas remotas. Graba hoy y compara tu fluidez en 7 días.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setTab('speak')}
                  className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-violet-500/20 px-4 py-2.5 text-sm font-semibold text-violet-200 ring-1 ring-violet-500/40 transition hover:bg-violet-500/30 light:bg-violet-50 light:text-violet-800"
                >
                  <Mic className="h-4 w-4" />
                  Ir a practicar voz
                </button>
              </div>
            </div>

            {/* Weakness Radar (Sprints filtered by activeTrack!) */}
            <WeaknessRadar
              stats={radar.stats}
              weakestCategory={radar.weakestCategory}
              sprintFallbackCategory={radar.sprintFallbackCategory}
              hasData={radar.hasData}
              onStartSprint={(category: TrapCategory) =>
                launchSession({
                  title: `Sprint 3 min · ${TRAP_CATEGORY_LABELS[category].shortLabel}`,
                  packIds: activeTrackPackIds,
                  trapCategory: category,
                  limit: 4,
                })
              }
            />

            {/* Quick link to full Routes catalog */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900/60 p-4 light:border-slate-200 light:bg-white">
              <div>
                <p className="text-sm font-bold text-white light:text-slate-950">
                  Explora los {studyPackEntries.length} packs y descárgalos para modo avión
                </p>
                <p className="text-xs text-slate-400 light:text-slate-600">
                  Desde Día a Día A2 y Viajes hasta Entrevistas Técnicas y Code Reviews.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTab('routes')}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 light:bg-emerald-50 light:text-emerald-800"
              >
                <Compass className="h-4 w-4" />
                Ver todas las rutas →
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Mobile Bottom 4-Tab Navigation with safe-area-inset-bottom */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-800 bg-slate-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md sm:hidden light:border-slate-200 light:bg-white/95">
        <div className="flex h-16 items-center justify-around px-2">
          {(
            [
              { id: 'today', label: 'Hoy', icon: Home },
              { id: 'routes', label: 'Rutas', icon: Compass },
              { id: 'speak', label: 'Hablar', icon: Mic },
              { id: 'challenges', label: 'Retos 60s', icon: Headphones },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                if (id === 'challenges') setDeepLinkChallenge(null);
                setTab(id);
              }}
              className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-3 py-1 text-[11px] font-semibold ${
                tab === id ? 'text-emerald-400 light:text-emerald-700' : 'text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </nav>

      {settingsOpen && (
        <Suspense fallback={null}>
          <SettingsModal
            open={settingsOpen}
            manifest={content.manifest}
            theme={theme}
            classicRatings={classicRatings}
            showTechnicalLabels={showTechnicalLabels}
            storagePersisted={storagePersisted}
            onToggleTheme={handleToggleTheme}
            onToggleClassicRatings={handleToggleClassicRatings}
            onToggleTechnicalLabels={handleToggleTechnicalLabels}
            onProgressImported={async () => {
              await refreshDbState();
            }}
            onOfflineChanged={() => setOfflineVersion((v) => v + 1)}
            onClose={() => setSettingsOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}

export default App;
