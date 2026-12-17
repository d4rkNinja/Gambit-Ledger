import { Activity, Archive, BarChart3, ScanSearch, Trophy } from 'lucide-react';
import { BrandMark } from '@/components/common/BrandMark';
import { StatusDot } from '@/components/common/StatusDot';
import { ThemeToggle } from '@/components/common/ThemeToggle';
import { useBenchmarkStore, type AppTab } from '@/store/benchmarkStore';
import { cn } from '@/lib/utils';

const NAV: Array<{ id: AppTab; label: string; icon: typeof Activity }> = [
  { id: 'arena', label: 'Arena', icon: Activity },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'inspector', label: 'Inspector', icon: ScanSearch },
  { id: 'history', label: 'History', icon: Archive },
  { id: 'tournament', label: 'Tournament', icon: Trophy },
];

function NavButtons({ compact = false }: { compact?: boolean }) {
  const activeTab = useBenchmarkStore((state) => state.activeTab);
  const setActiveTab = useBenchmarkStore((state) => state.setActiveTab);
  return (
    <nav aria-label="Primary" className={cn('flex items-center gap-0.5', compact && 'w-full')}>
      {NAV.map((item) => {
        const Icon = item.icon;
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveTab(item.id)}
            className={cn(
              'focus-ring relative flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 font-mono text-micro uppercase tracking-[0.09em] transition-colors duration-[var(--duration-micro)] ease-settle',
              active ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:bg-secondary/60 hover:text-foreground',
              compact && 'flex-1 justify-center px-2',
            )}
            aria-label={item.label}
            aria-current={active ? 'page' : undefined}
          >
            <Icon className="size-3 shrink-0" />
            {compact ? <span className="hidden sm:inline">{item.label}</span> : item.label}
          </button>
        );
      })}
    </nav>
  );
}

export function Header() {
  const snapshot = useBenchmarkStore((state) => state.snapshot);
  const tournament = useBenchmarkStore((state) => state.tournament);
  const running = tournament?.status === 'running' || snapshot?.status === 'running';
  const statusText =
    tournament?.status === 'running'
      ? `Tournament · ${Math.min(tournament.currentGameIndex + 1, tournament.schedule.length)}/${tournament.schedule.length}`
      : snapshot?.status === 'running'
        ? `Running · ply ${snapshot.currentState.ply}`
        : snapshot?.status === 'paused'
          ? 'Paused'
          : snapshot?.status === 'completed'
            ? 'Completed'
            : snapshot?.status === 'aborted'
              ? 'Stopped'
              : 'Ready';

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur-sm">
      <div className="mx-auto max-w-[1800px] px-3 md:px-5">
        <div className="flex h-14 items-center gap-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandMark />
            <div className="min-w-0">
              <div className="truncate font-serif text-heading font-semibold leading-none tracking-[-0.01em]">
                Gambit Ledger
              </div>
              <div className="micro-label mt-1 hidden sm:block">AI chess reasoning benchmark</div>
            </div>
          </div>

          <div className="ml-auto hidden lg:block">
            <NavButtons />
          </div>

          <div className="ml-auto flex items-center gap-3 lg:ml-0">
            <div className="hidden items-center gap-1.5 border border-border px-2 py-1 md:flex">
              <span className="font-mono text-micro uppercase tracking-[0.1em] text-muted-foreground">
                protocol v1.0
              </span>
            </div>
            <div className="flex items-center gap-1.5" aria-live="polite">
              <StatusDot tone={running ? 'live' : snapshot?.status === 'completed' ? 'success' : 'muted'} pulse={running} />
              <span className="font-mono text-micro uppercase tracking-[0.08em] text-muted-foreground">
                {statusText}
              </span>
            </div>
            <ThemeToggle />
          </div>
        </div>
        <div className="flex pb-2 lg:hidden">
          <NavButtons compact />
        </div>
      </div>
    </header>
  );
}
