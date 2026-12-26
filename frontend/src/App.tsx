import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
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
import { DailyProgressBento } from './components/DailyProgressBento';
import { DestrabaLogoMark, TierIllustration, TrackIllustration } from './components/DestrabaIcons';
import { OnboardingFlow } from './components/OnboardingFlow';
import { SessionRunner } from './components/SessionRunner';
import { WeaknessRadar } from './components/WeaknessRadar';
import { soundEffects } from './engine/soundEffects';

const DiagnosticQuiz = lazy(() =>
  import('./components/DiagnosticQuiz').then((m) => ({ default: m.DiagnosticQuiz })),
);
const RoutesCatalog = lazy(() =>
  import('./components/RoutesCatalog').then((m) => ({ default: m.RoutesCatalog })),
);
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
  const [soundEffectsEnabled, setSoundEffectsEnabled] = useState(true);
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
      soundFx,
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
      getMeta<boolean>('soundEffectsEnabled', true, db),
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
    setSoundEffectsEnabled(soundFx);
    soundEffects.setEnabled(soundFx);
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
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (theme === 'light') {
      root.classList.add('light');
      root.classList.remove('dark');
      metaTheme?.setAttribute('content', '#FAF7F2');
    } else {
      root.classList.add('dark');
      root.classList.remove('light');
      metaTheme?.setAttribute('content', '#121118');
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
        badgeEs: 'Oído real (A2–B1)',
        hookEs: '¿Entiendes inglés real o solo inglés de escuela?',
      },
      {
        slug: 'calcos',
        packId: 'diagnostic-calcos',
        badgeEs: 'Trampas clásicas ES→EN (A2–B1)',
        hookEs: '5 frases en inglés que casi todos los hispanohablantes decimos mal',
      },
      {
        slug: 'tech',
        packId: 'diagnostic-5',
        badgeEs: 'Remoto y tech (B2–C1)',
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

  const handleToggleSoundEffects = useCallback(async () => {
    const next = !soundEffectsEnabled;
    setSoundEffectsEnabled(next);
    soundEffects.setEnabled(next);
    await setMeta('soundEffectsEnabled', next, db);
    if (next) soundEffects.playCorrect();
  }, [soundEffectsEnabled]);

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
      <div className="destraba-canvas flex min-h-dvh flex-col items-center justify-center gap-3">
        <DestrabaLogoMark className="h-9 w-9 animate-pulse text-emerald-400 light:text-emerald-700" />
        <p className="text-sm text-[var(--ink-secondary)]">Preparando Destraba...</p>
      </div>
    );
  }

  const studyPackEntries = content.manifest.packs.filter((p) => p.track !== 'diagnostic');
  const trackMeta = TRACK_META[activeTrack];
  const tierMeta = COMFORT_TIER_META[comfortTier];
  const seenInActiveTrack = Array.from(cardStates.values()).filter((st) =>
    activeTrackPackIds.includes(st.packId),
  ).length;

  const trackHeroAccent =
    activeTrack === 'foundations'
      ? 'border-amber-500/35 light:border-amber-300'
      : activeTrack === 'everyday'
        ? 'border-sky-500/35 light:border-sky-300'
        : 'border-emerald-500/35 light:border-emerald-300';

  return (
    <div
      data-track={activeTrack}
      className="destraba-canvas min-h-dvh pb-[calc(5rem+env(safe-area-inset-bottom))] sm:pb-10"
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-surface)] bg-[#121118]/85 backdrop-blur-md light:bg-[#FAF7F2]/90">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <button
            type="button"
            onClick={() => setTab('today')}
            className="flex shrink-0 items-center gap-2.5 text-left"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-stone-950 shadow-sm shadow-emerald-500/30">
              <DestrabaLogoMark className="h-5 w-5" />
            </div>
            <div className="flex items-baseline whitespace-nowrap">
              <span className="font-display text-base font-extrabold tracking-tight text-[var(--ink-primary)]">
                Destraba
              </span>
              <span className="ml-1.5 hidden text-xs font-medium text-[var(--ink-muted)] md:inline">
                Inglés al oído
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
                className={`inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  tab === id
                    ? 'bg-emerald-500/15 text-emerald-300 light:bg-emerald-100/80 light:text-emerald-900'
                    : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                {label}
              </button>
            ))}
          </nav>

          {/* Right actions */}
          <div className="flex items-center gap-2">
            {isOffline && (
              <span
                title="Sin conexión — funcionando con packs guardados"
                className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-semibold text-amber-300 light:bg-amber-100 light:text-amber-900"
              >
                <WifiOff className="h-3 w-3" />
                Sin conexión
              </span>
            )}

            {streak > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-300 light:bg-emerald-100 light:text-emerald-900">
                <Flame className="h-3.5 w-3.5 text-amber-400 light:text-amber-600" />
                {streak}d
              </span>
            )}

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Ajustes, modo sin conexión y respaldo"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-surface)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 mx-auto max-w-5xl px-4 pt-4">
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
          <Suspense
            fallback={
              <div className="py-12 text-center text-sm text-[var(--ink-secondary)]">
                Cargando retos de 60s...
              </div>
            }
          >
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
          </Suspense>
        )}

        {/* TAB: RUTAS */}
        {tab === 'routes' && (
          <Suspense
            fallback={
              <div className="py-12 text-center text-sm text-[var(--ink-secondary)]">
                Cargando catálogo de rutas...
              </div>
            }
          >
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
          </Suspense>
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

        {/* TAB: HOY (Editorial Bento Home with Daily Goal Ring + 7-day Calendar) */}
        {tab === 'today' && (
          <div className="space-y-5 py-2">
            {/* Quick 1-tap Route & Comfort Tier Bar */}
            <div className="surface-card rounded-2xl p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-2 rounded-full bg-emerald-500/12 py-1 pr-3 pl-1.5 font-semibold text-emerald-300 light:bg-emerald-100 light:text-emerald-900">
                    <TrackIllustration track={activeTrack} active className="h-5 w-5" />
                    {trackMeta.label}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] py-1 pr-3 pl-1.5 font-medium text-[var(--ink-primary)]">
                    <TierIllustration tier={comfortTier} active className="h-5 w-5" />
                    {tierMeta.label}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setRouteQuickPickerOpen((v) => !v)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3 text-xs font-medium text-[var(--ink-primary)] hover:border-emerald-400/50"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  {routeQuickPickerOpen ? 'Cerrar' : 'Cambiar ruta o apoyo'}
                </button>
              </div>

              {routeQuickPickerOpen && (
                <div className="animate-card-enter mt-3.5 grid gap-3 border-t border-[var(--border-surface)] pt-3.5 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-[var(--ink-muted)] uppercase">
                      Ruta activa
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {(['foundations', 'everyday', 'tech_remote'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => handleSelectTrack(t)}
                          className={`group inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition ${
                            activeTrack === t
                              ? 'bg-emerald-500 text-stone-950'
                              : 'border border-[var(--border-surface)] bg-[var(--bg-subtle)] text-[var(--ink-primary)]'
                          }`}
                        >
                          <TrackIllustration
                            track={t}
                            active={activeTrack === t}
                            className="h-5 w-5"
                          />
                          {TRACK_META[t].shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-[var(--ink-muted)] uppercase">
                      Nivel de apoyo
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {(['guided', 'assisted', 'pro'] as const).map((tier) => (
                        <button
                          key={tier}
                          type="button"
                          onClick={() => handleSelectComfortTier(tier)}
                          className={`group inline-flex min-h-10 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition ${
                            comfortTier === tier
                              ? 'bg-emerald-500 text-stone-950'
                              : 'border border-[var(--border-surface)] bg-[var(--bg-subtle)] text-[var(--ink-primary)]'
                          }`}
                        >
                          <TierIllustration
                            tier={tier}
                            active={comfortTier === tier}
                            className="h-5 w-5"
                          />
                          {COMFORT_TIER_META[tier].shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Bento Row 1: Daily 5-min Hero (7 cols) + Daily Goal Ring & 7-day Calendar (5 cols) */}
            <div className="grid gap-4 lg:grid-cols-12">
              <div
                className={`surface-card flex flex-col justify-between rounded-3xl p-6 lg:col-span-7 ${trackHeroAccent}`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-3 py-1 text-xs font-semibold text-emerald-300 light:bg-emerald-100 light:text-emerald-900">
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>5 minutos al día · audio natural y claro · gratis</span>
                    </div>
                    <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-[var(--ink-primary)] sm:text-3xl">
                      Tu entrenamiento de hoy
                    </h1>
                    <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
                      {trackMeta.subtitle}
                    </p>
                  </div>
                  <TrackIllustration
                    track={activeTrack}
                    active
                    className="hidden h-14 w-14 shrink-0 sm:block"
                  />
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
                    className="btn-tactile inline-flex min-h-12 items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-stone-950 hover:bg-emerald-400"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    {dueCountInTrack > 0
                      ? `Repasar ahora (${dueCountInTrack} ${dueCountInTrack === 1 ? 'pendiente' : 'pendientes'})`
                      : 'Empezar sesión (6 frases)'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDeepLinkChallenge(null);
                      setTab('challenges');
                    }}
                    className="btn-tactile inline-flex min-h-12 items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-4 py-3 text-xs font-semibold text-[var(--ink-primary)]"
                  >
                    <Headphones className="h-4 w-4 text-emerald-400 light:text-emerald-700" />
                    Retos de 60s
                  </button>
                </div>

                <div className="mt-5 flex flex-wrap gap-4 border-t border-[var(--border-surface)] pt-4 text-xs text-[var(--ink-secondary)]">
                  <span>
                    <strong className="text-[var(--ink-primary)]">{seenInActiveTrack}</strong> /{' '}
                    {activeTrackCards.length} frases en esta ruta
                  </span>
                  <span>
                    <strong className="text-[var(--ink-primary)]">{reviewLogs.length}</strong>{' '}
                    repasos totales
                  </span>
                </div>
              </div>

              <div className="lg:col-span-5">
                <DailyProgressBento reviewLogs={reviewLogs} streak={streak} dailyGoal={6} />
              </div>
            </div>

            {/* Bento Row 2: Weakness Radar (7 cols) + Speaking Day 1 vs Day 7 Spotlight (5 cols) */}
            <div className="grid gap-4 lg:grid-cols-12">
              <div className="lg:col-span-7">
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
              </div>

              <div className="surface-card flex flex-col justify-between rounded-3xl p-6 lg:col-span-5">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/15 px-3 py-1 text-xs font-semibold text-indigo-300 light:bg-indigo-100 light:text-indigo-900">
                    <Mic className="h-3.5 w-3.5" />
                    Hablar · día 1 vs. día 7
                  </span>
                  <h2 className="mt-3 text-xl font-extrabold tracking-tight text-[var(--ink-primary)]">
                    Suelta la lengua sin miedo ni juicios
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
                    Practica 8 situaciones cotidianas (café, viajes, presentarte) o 15 preguntas de
                    entrevistas remotas. Graba hoy y compara tu fluidez en 7 días.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setTab('speak')}
                  className="btn-tactile mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-indigo-500/20 px-4 py-2.5 text-sm font-semibold text-indigo-200 ring-1 ring-indigo-400/40 hover:bg-indigo-500/28 light:bg-indigo-50 light:text-indigo-900"
                >
                  <Mic className="h-4 w-4" />
                  Ir a practicar voz
                </button>
              </div>
            </div>

            {/* Quick link to full Routes catalog */}
            <div className="surface-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
              <div>
                <p className="text-sm font-bold text-[var(--ink-primary)]">
                  Explora los {studyPackEntries.length} packs y descárgalos para modo avión
                </p>
                <p className="text-xs text-[var(--ink-secondary)]">
                  Desde día a día A2 y viajes hasta entrevistas técnicas y code reviews.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTab('routes')}
                className="btn-tactile inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/12 px-4 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 light:bg-emerald-50 light:text-emerald-900"
              >
                <Compass className="h-4 w-4" />
                Ver todas las rutas →
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Mobile Bottom 4-Tab Navigation with safe-area-inset-bottom */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-surface)] bg-[#121118]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md sm:hidden light:bg-[#FAF7F2]/95">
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
                tab === id
                  ? 'text-emerald-400 light:text-emerald-800'
                  : 'text-[var(--ink-muted)]'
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
            soundEffectsEnabled={soundEffectsEnabled}
            storagePersisted={storagePersisted}
            onToggleTheme={handleToggleTheme}
            onToggleClassicRatings={handleToggleClassicRatings}
            onToggleTechnicalLabels={handleToggleTechnicalLabels}
            onToggleSoundEffects={handleToggleSoundEffects}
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
