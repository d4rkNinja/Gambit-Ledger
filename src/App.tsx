import { lazy, Suspense, useEffect } from 'react';
import { ArenaView } from '@/components/arena/ArenaView';
import { Header } from '@/components/Header';
import { useBenchmarkStore } from '@/store/benchmarkStore';
import { PROMPT_VERSION, PROTOCOL_VERSION } from '@/types';

const AnalyticsView = lazy(() =>
  import('@/components/analytics/AnalyticsView').then((module) => ({ default: module.AnalyticsView })),
);
const ExecutionInspector = lazy(() =>
  import('@/components/inspector/ExecutionInspector').then((module) => ({
    default: module.ExecutionInspector,
  })),
);
const HistoryView = lazy(() =>
  import('@/components/history/HistoryView').then((module) => ({ default: module.HistoryView })),
);
const TournamentView = lazy(() =>
  import('@/components/tournament/TournamentView').then((module) => ({
    default: module.TournamentView,
  })),
);

function ViewFallback() {
  return (
    <div className="flex min-h-40 items-center justify-center border border-border bg-card px-4 py-10" role="status" aria-label="Loading workspace">
      <div className="flex items-center gap-2 font-mono text-micro uppercase tracking-[0.1em] text-muted-foreground">
        <span className="size-1.5 rounded-full bg-foreground status-live" aria-hidden="true" />
        Loading workspace
      </div>
    </div>
  );
}

export default function App() {
  const activeTab = useBenchmarkStore((state) => state.activeTab);
  const historyStatus = useBenchmarkStore((state) => state.historyStatus);
  const refreshHistory = useBenchmarkStore((state) => state.refreshHistory);

  useEffect(() => {
    if (historyStatus === 'idle') void refreshHistory();
  }, [historyStatus, refreshHistory]);

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="mx-auto w-full max-w-[1800px] flex-1 px-3 py-3 md:px-5 md:py-4">
        <Suspense fallback={<ViewFallback />}>
          <div key={activeTab} className="view-enter">
            {activeTab === 'arena' ? <ArenaView /> : null}
            {activeTab === 'analytics' ? <AnalyticsView /> : null}
            {activeTab === 'inspector' ? <ExecutionInspector /> : null}
            {activeTab === 'history' ? <HistoryView /> : null}
            {activeTab === 'tournament' ? <TournamentView /> : null}
          </div>
        </Suspense>
      </main>
      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-[1800px] flex-wrap items-center justify-between gap-2 px-3 py-3 font-mono text-micro uppercase tracking-[0.08em] text-muted-foreground md:px-5">
          <span>Gambit Ledger · frontend-only reasoning benchmark</span>
          <span>No chess engine · no opening book · no tablebase · no server</span>
          <span>Protocol {PROTOCOL_VERSION} · prompt {PROMPT_VERSION}</span>
        </div>
      </footer>
    </div>
  );
}
