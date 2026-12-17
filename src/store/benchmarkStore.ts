import { create } from 'zustand';
import { createDefaultAgentConfig, selfPlayAgent, toAgentSnapshot, validateAgentConfig } from '@/lib/agents';
import { validateFen } from '@/lib/chess';
import { BenchmarkEngine } from '@/lib/engine';
import { deleteBenchmark, listBenchmarks, parseBenchmarkImport, saveBenchmark } from '@/lib/persistence';
import { buildRoundRobinSchedule, computeLeaderboard } from '@/lib/tournament';
import type {
  AgentColor,
  AgentConfig,
  BenchmarkRecord,
  BenchmarkSettings,
  BenchmarkSnapshot,
  TournamentGameResult,
  TournamentSnapshot,
} from '@/types';

export type AppTab = 'arena' | 'analytics' | 'inspector' | 'history' | 'tournament';
export type BoardOrientation = 'white' | 'black';

interface BenchmarkStore {
  agents: Record<AgentColor, AgentConfig>;
  settings: BenchmarkSettings;
  activeTab: AppTab;
  snapshot: BenchmarkSnapshot | null;
  engine: BenchmarkEngine | null;
  boardOrientation: BoardOrientation;
  replayRecord: BenchmarkRecord | null;
  replayPly: number | null;
  selectedTurnId: string | null;
  launchError: string | null;
  history: BenchmarkRecord[];
  historyStatus: 'idle' | 'loading' | 'ready' | 'error';
  historyError: string | null;
  tournament: TournamentSnapshot | null;
  tournamentEntrants: AgentConfig[];

  updateAgent: (color: AgentColor, patch: Partial<AgentConfig>) => void;
  swapAgents: () => void;
  updateSettings: (patch: Partial<BenchmarkSettings>) => void;
  setActiveTab: (tab: AppTab) => void;
  setBoardOrientation: (orientation: BoardOrientation) => void;
  setReplayPly: (ply: number | null) => void;
  setSelectedTurnId: (turnId: string | null) => void;
  openReplay: (record: BenchmarkRecord) => void;
  exitReplay: () => void;

  startBenchmark: (options?: { step?: boolean }) => void;
  pauseBenchmark: () => void;
  resumeBenchmark: () => void;
  stepBenchmark: () => void;
  stopBenchmark: () => void;
  restartBenchmark: () => void;

  refreshHistory: () => Promise<void>;
  importBenchmarkText: (text: string) => Promise<void>;
  removeHistoryRecord: (id: string) => Promise<void>;

  resetTournamentEntrantsToArena: () => void;
  addTournamentEntrant: (config?: AgentConfig) => void;
  updateTournamentEntrant: (id: string, patch: Partial<AgentConfig>) => void;
  removeTournamentEntrant: (id: string) => void;
  startTournament: (entrantsOverride?: AgentConfig[]) => void;
  stopTournament: () => void;
}

let tournamentAbortController: AbortController | null = null;
let tournamentEngine: BenchmarkEngine | null = null;

function makeId(prefix: string): string {
  return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)}`;
}

function cloneAgent(config: AgentConfig, suffix: string): AgentConfig {
  return { ...config, id: makeId(`entrant-${suffix}`) };
}

function mergeHistory(history: BenchmarkRecord[], record: BenchmarkRecord): BenchmarkRecord[] {
  return [record, ...history.filter((entry) => entry.id !== record.id)].sort(
    (a, b) => b.timestamp - a.timestamp,
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export const useBenchmarkStore = create<BenchmarkStore>((set, get) => ({
  agents: {
    white: createDefaultAgentConfig('white'),
    black: createDefaultAgentConfig('black'),
  },
  settings: {
    mode: 'single',
    startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    maxPly: 200,
    gamesPerMatchup: 2,
  },
  activeTab: 'arena',
  snapshot: null,
  engine: null,
  boardOrientation: 'white',
  replayRecord: null,
  replayPly: null,
  selectedTurnId: null,
  launchError: null,
  history: [],
  historyStatus: 'idle',
  historyError: null,
  tournament: null,
  tournamentEntrants: [
    createDefaultAgentConfig('white'),
    createDefaultAgentConfig('black'),
  ],

  updateAgent: (color, patch) =>
    set((state) => ({
      agents: { ...state.agents, [color]: { ...state.agents[color], ...patch } },
    })),

  swapAgents: () =>
    set((state) => ({
      agents: {
        white: { ...state.agents.black, id: 'white-agent' },
        black: { ...state.agents.white, id: 'black-agent' },
      },
    })),

  updateSettings: (patch) => set((state) => ({ settings: { ...state.settings, ...patch } })),
  setActiveTab: (activeTab) => set({ activeTab }),
  setBoardOrientation: (boardOrientation) => set({ boardOrientation }),

  setReplayPly: (ply) =>
    set((state) => {
      const max = (state.replayRecord?.stateHistory ?? state.snapshot?.stateHistory ?? []).length - 1;
      if (max < 0 || ply == null) return { replayPly: null };
      return { replayPly: Math.max(0, Math.min(ply, max)) };
    }),

  setSelectedTurnId: (selectedTurnId) => set({ selectedTurnId }),

  openReplay: (record) =>
    set({
      replayRecord: record,
      replayPly: record.stateHistory.length - 1,
      selectedTurnId: record.turns.at(-1)?.id ?? null,
      activeTab: 'arena',
      launchError: null,
    }),

  exitReplay: () => set({ replayRecord: null, replayPly: null }),

  startBenchmark: (options) => {
    const state = get();
    const { settings, agents } = state;
    if (settings.mode === 'head-to-head') {
      get().startTournament([{ ...agents.white }, { ...agents.black }]);
      return;
    }
    if (settings.mode === 'tournament') {
      get().startTournament();
      return;
    }

    const fenCheck = validateFen(settings.startFen);
    if (!fenCheck.valid) {
      set({ launchError: fenCheck.message });
      return;
    }
    const effectiveAgents =
      settings.mode === 'self-play'
        ? {
            white: selfPlayAgent(agents.white, 'white'),
            black: selfPlayAgent(agents.white, 'black'),
          }
        : { white: { ...agents.white }, black: { ...agents.black } };
    const configs = Object.values(effectiveAgents);
    const errors = [...new Set(configs.flatMap(validateAgentConfig))];
    if (errors.length) {
      set({ launchError: errors.join(' ') });
      return;
    }

    const previous = state.engine;
    if (previous) previous.stop();
    const benchmarkId = makeId('benchmark');
    let saved = false;
    let engineRef: BenchmarkEngine | null = null;
    const engine: BenchmarkEngine = new BenchmarkEngine({
      benchmarkId,
      mode: settings.mode,
      initialFen: settings.startFen,
      settings: { ...settings },
      agents: effectiveAgents,
      executorFactory: () => ({
        execute: async (request) => {
          const { OpenAIAgentExecutor } = await import('@/lib/agentRuntime');
          return new OpenAIAgentExecutor().execute(request);
        },
      }),
      onSnapshot: (snapshot) => {
        const activeEngine = engineRef;
        if (!activeEngine || get().engine !== activeEngine) return;
        set({ snapshot });
        if (snapshot.record && !saved && snapshot.record.outcome.kind !== 'aborted') {
          saved = true;
          set((current) => ({ history: mergeHistory(current.history, snapshot.record!) }));
          void saveBenchmark(snapshot.record)
            .then(() => get().refreshHistory())
            .catch((error: unknown) => set({ historyError: errorMessage(error) }));
        }
      },
    });
    engineRef = engine;
    set({
      engine,
      snapshot: engine.getSnapshot(),
      launchError: null,
      replayRecord: null,
      replayPly: null,
      selectedTurnId: null,
      activeTab: 'arena',
    });
    if (options?.step) engine.step();
    else engine.start();
  },

  pauseBenchmark: () => get().engine?.pause(),
  resumeBenchmark: () => get().engine?.resume(),
  stepBenchmark: () => {
    const engine = get().engine;
    const status = get().snapshot?.status;
    if (engine && status === 'paused') {
      engine.step();
      return;
    }
    if (engine && status === 'running') return;
    get().startBenchmark({ step: true });
  },
  stopBenchmark: () => get().engine?.stop(),

  restartBenchmark: () => {
    const engine = get().engine;
    if (engine) engine.stop();
    get().startBenchmark();
  },

  refreshHistory: async () => {
    set({ historyStatus: 'loading', historyError: null });
    try {
      const history = await listBenchmarks();
      set({ history, historyStatus: 'ready' });
    } catch (error) {
      set({ historyStatus: 'error', historyError: errorMessage(error) });
    }
  },

  importBenchmarkText: async (text) => {
    const record = parseBenchmarkImport(text);
    await saveBenchmark(record);
    set((state) => ({ history: mergeHistory(state.history, record) }));
  },

  removeHistoryRecord: async (id) => {
    await deleteBenchmark(id);
    set((state) => ({
      history: state.history.filter((record) => record.id !== id),
      replayRecord: state.replayRecord?.id === id ? null : state.replayRecord,
    }));
  },

  resetTournamentEntrantsToArena: () => {
    const { agents } = get();
    set({
      tournamentEntrants: [
        cloneAgent({ ...agents.white, label: agents.white.label || 'White agent' }, 'white'),
        cloneAgent({ ...agents.black, label: agents.black.label || 'Black agent' }, 'black'),
      ],
    });
  },

  addTournamentEntrant: (config) => {
    const source = config ?? get().agents.white;
    set((state) => ({
      tournamentEntrants: [
        ...state.tournamentEntrants,
        cloneAgent({ ...source, label: source.label || source.model }, `model${state.tournamentEntrants.length + 1}`),
      ],
    }));
  },

  updateTournamentEntrant: (id, patch) =>
    set((state) => ({
      tournamentEntrants: state.tournamentEntrants.map((entrant) =>
        entrant.id === id ? { ...entrant, ...patch } : entrant,
      ),
    })),

  removeTournamentEntrant: (id) =>
    set((state) => ({
      tournamentEntrants: state.tournamentEntrants.filter((entrant) => entrant.id !== id),
    })),

  startTournament: (entrantsOverride) => {
    if (get().tournament?.status === 'running') return;
    const { settings } = get();
    const fenCheck = validateFen(settings.startFen);
    if (!fenCheck.valid) {
      set({ launchError: fenCheck.message });
      return;
    }
    const entrants = (entrantsOverride ?? get().tournamentEntrants).map((entrant) => ({ ...entrant }));
    if (entrants.length < 2) {
      set({ launchError: 'A tournament needs at least two entrants.' });
      return;
    }
    const uniqueIds = new Set<string>();
    for (const entrant of entrants) {
      if (uniqueIds.has(entrant.id)) {
        set({ launchError: 'Tournament entrants must have unique IDs.' });
        return;
      }
      uniqueIds.add(entrant.id);
      const errors = validateAgentConfig(entrant);
      if (errors.length) {
        set({ launchError: `${entrant.label}: ${errors.join(' ')}` });
        return;
      }
    }

    const schedule = buildRoundRobinSchedule(entrants, settings.gamesPerMatchup);
    if (!schedule.length) {
      set({ launchError: 'The tournament schedule is empty.' });
      return;
    }
    const tournament: TournamentSnapshot = {
      id: makeId('tournament'),
      status: 'running',
      entrants: entrants.map(toAgentSnapshot),
      games: [],
      schedule,
      currentGameIndex: 0,
      leaderboard: computeLeaderboard(entrants.map(toAgentSnapshot), []),
      startedAt: Date.now(),
      endedAt: null,
      error: null,
    };
    const controller = new AbortController();
    tournamentAbortController = controller;
    set({ tournament, activeTab: 'tournament', launchError: null });

    void (async () => {
      const games: TournamentGameResult[] = [];
      try {
        for (let index = 0; index < schedule.length; index += 1) {
          if (controller.signal.aborted) break;
          const pairing = schedule[index];
          const white = entrants.find((entrant) => entrant.id === pairing.whiteEntrantId);
          const black = entrants.find((entrant) => entrant.id === pairing.blackEntrantId);
          if (!white || !black) throw new Error('Tournament pairing references a missing entrant.');
          set((state) =>
            state.tournament
              ? { tournament: { ...state.tournament, currentGameIndex: index } }
              : {},
          );
          const benchmarkId = makeId('tournament-game');
          let saved = false;
          const engine = new BenchmarkEngine({
            benchmarkId,
            mode: 'tournament',
            initialFen: settings.startFen,
            settings: { ...settings, mode: 'tournament' },
            agents: { white, black },
            executorFactory: () => ({
              execute: async (request) => {
                const { OpenAIAgentExecutor } = await import('@/lib/agentRuntime');
                return new OpenAIAgentExecutor().execute(request);
              },
            }),
            onSnapshot: (snapshot) => {
              if (tournamentAbortController !== controller) return;
              set({ snapshot });
              if (snapshot.record && !saved && snapshot.record.outcome.kind !== 'aborted') {
                saved = true;
                set((state) => ({ history: mergeHistory(state.history, snapshot.record!) }));
                void saveBenchmark(snapshot.record)
                  .then(() => get().refreshHistory())
                  .catch((error: unknown) => set({ historyError: errorMessage(error) }));
              }
            },
          });
          tournamentEngine = engine;
          engine.start();
          await engine.waitForCompletion();
          const record = engine.getSnapshot().record;
          if (controller.signal.aborted) break;
          if (!record || record.outcome.kind === 'aborted') break;
          const gameResult: TournamentGameResult = {
            index,
            benchmarkId: record.id,
            whiteEntrantId: white.id,
            blackEntrantId: black.id,
            whiteLabel: white.label,
            blackLabel: black.label,
            outcome: record.outcome,
            metrics: record.metrics,
            durationMs: record.durationMs,
            completedAt: record.completedAt ?? Date.now(),
          };
          games.push(gameResult);
          const entrantsSnapshot = entrants.map(toAgentSnapshot);
          set((state) =>
            state.tournament
              ? {
                  tournament: {
                    ...state.tournament,
                    games: [...games],
                    leaderboard: computeLeaderboard(entrantsSnapshot, games),
                    currentGameIndex: index + 1,
                  },
                }
              : {},
          );
        }
      } catch (error) {
        if (tournamentAbortController === controller) {
          set((state) =>
            state.tournament
              ? { tournament: { ...state.tournament, status: 'aborted', error: errorMessage(error), endedAt: Date.now() } }
              : {},
          );
        }
        return;
      } finally {
        if (tournamentAbortController === controller) {
          tournamentEngine = null;
        }
      }
      if (tournamentAbortController === controller) {
        set((state) =>
          state.tournament
            ? {
                tournament: {
                  ...state.tournament,
                  status: controller.signal.aborted ? 'aborted' : 'completed',
                  endedAt: Date.now(),
                  leaderboard: computeLeaderboard(state.tournament.entrants, games),
                },
              }
            : {},
        );
        tournamentAbortController = null;
      }
    })();
  },

  stopTournament: () => {
    tournamentAbortController?.abort();
    tournamentEngine?.stop();
    set((state) =>
      state.tournament && state.tournament.status === 'running'
        ? { tournament: { ...state.tournament, status: 'aborted', endedAt: Date.now() } }
        : {},
    );
  },
}));
