import { useEffect, useMemo, useRef, useState } from 'react';
import { AgentColorDot } from '@/components/common/AgentColorDot';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusDot } from '@/components/common/StatusDot';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { useBenchmarkStore } from '@/store/benchmarkStore';
import type { AgentColor, BenchmarkOutcome, BenchmarkSnapshot, ExecutionLog, LogKind, TurnRecord } from '@/types';

type LogFilter = 'all' | 'moves' | 'errors';

// 'retry' is not yet in the LogKind union; widen locally so a runtime retry
// entry renders (and tints sky/indigo) instead of breaking the panel.
type AnyLogKind = LogKind | 'retry';

const EMPTY_LOGS: ExecutionLog[] = [];

const MOVE_KINDS = new Set<AnyLogKind>(['tool-call', 'accepted', 'rejected', 'retry']);
const ERROR_KINDS = new Set<AnyLogKind>(['error', 'outcome']);

function kindOf(log: ExecutionLog): AnyLogKind {
  return log.kind as AnyLogKind;
}

function clock(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function colorLabel(color: AgentColor): string {
  return capitalize(color);
}

function outcomeTitle(outcome: BenchmarkOutcome): string {
  if (outcome.kind === 'aborted') return `Stopped · ${outcome.reason}`;
  if (outcome.result === 'draw') return `Draw · ${outcome.reason}`;
  if (outcome.result === 'forfeit') {
    return `Forfeit · ${outcome.forfeitColor ? colorLabel(outcome.forfeitColor) : 'Agent'} · ${outcome.reason}`;
  }
  if (outcome.winner) return `${colorLabel(outcome.winner)} wins · ${outcome.reason}`;
  return `Ended · ${outcome.reason}`;
}

interface NowBanner {
  title: string;
  detail: string | null;
}

function deriveNow(snapshot: BenchmarkSnapshot | null): NowBanner {
  if (!snapshot) {
    return { title: 'No run yet', detail: 'Start a benchmark to watch requests, tool calls and validation here.' };
  }
  const { status, currentState, currentTurnId, outcome } = snapshot;
  if (status === 'running' || status === 'preparing') {
    if (status === 'preparing') return { title: 'Preparing run', detail: 'Waiting for the first request' };
    if (currentTurnId) return { title: `${colorLabel(currentState.turn)} to move`, detail: 'Request in flight' };
    return { title: 'Running', detail: 'Waiting for the next move' };
  }
  if (status === 'paused') {
    return { title: `Paused at ply ${currentState.ply}`, detail: `${colorLabel(currentState.turn)} to move` };
  }
  if (status === 'completed' || status === 'aborted') {
    if (outcome) return { title: outcomeTitle(outcome), detail: outcome.detail || null };
    return { title: capitalize(status), detail: null };
  }
  return { title: 'No run yet', detail: 'Start a benchmark to watch requests, tool calls and validation here.' };
}

type KindTone = 'danger' | 'warning' | 'success' | 'neutral';

// 'retry' had no neutral family slot in the original palette (indigo); it maps
// to neutral so the kind list stays readable without an off-system hue.
const KIND_TONES: Partial<Record<AnyLogKind, KindTone>> = {
  error: 'danger',
  rejected: 'warning',
  retry: 'neutral',
  accepted: 'success',
  outcome: 'neutral',
};

const TONE_ROW_CLASS: Record<KindTone, string> = {
  danger: 'bg-destructive-soft',
  warning: 'bg-warning-soft',
  success: 'bg-success-soft',
  neutral: 'bg-secondary/60',
};

const TONE_TEXT_CLASS: Record<KindTone, string> = {
  danger: 'text-destructive',
  warning: 'text-warning',
  success: 'text-success',
  neutral: 'text-muted-foreground',
};

const KIND_ROW_CLASS: Partial<Record<AnyLogKind, string>> = Object.fromEntries(
  Object.entries(KIND_TONES).map(([kind, tone]) => [kind, TONE_ROW_CLASS[tone]]),
) as Partial<Record<AnyLogKind, string>>;

const KIND_TITLE_CLASS: Partial<Record<AnyLogKind, string>> = Object.fromEntries(
  Object.entries(KIND_TONES)
    .filter(([kind]) => kind === 'error' || kind === 'rejected' || kind === 'retry')
    .map(([kind, tone]) => [kind, TONE_TEXT_CLASS[tone]]),
) as Partial<Record<AnyLogKind, string>>;

function ColorAvatar({ color }: { color: AgentColor | null }) {
  if (!color) return <span className="size-4 shrink-0 rounded-full border border-border bg-secondary" aria-hidden="true" />;
  return <AgentColorDot color={color} className="size-4 text-micro" />;
}

function LogRow({ log }: { log: ExecutionLog }) {
  const kind = kindOf(log);
  const meta = [
    log.durationMs != null ? `${Math.round(log.durationMs)}ms` : null,
    log.tokens != null ? `${log.tokens} tok` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className={cn('border-b border-border px-3 py-2 last:border-b-0', KIND_ROW_CLASS[kind])}>
      <div className="flex items-center gap-2">
        <span className="w-16 shrink-0 font-mono text-micro tabular-nums text-muted-foreground">{clock(log.timestamp)}</span>
        <ColorAvatar color={log.color} />
        <span
          className={cn(
            'truncate font-mono text-micro uppercase tracking-[0.08em] text-muted-foreground',
            kind === 'retry' && TONE_TEXT_CLASS.neutral,
            kind === 'rejected' && TONE_TEXT_CLASS.warning,
            kind === 'error' && TONE_TEXT_CLASS.danger,
          )}
        >
          {kind.replaceAll('-', ' ')}
        </span>
        {meta ? (
          <span className="ml-auto shrink-0 font-mono text-micro tabular-nums text-muted-foreground">{meta}</span>
        ) : null}
      </div>
      <div className={cn('mt-1 text-caption font-medium leading-snug', KIND_TITLE_CLASS[kind])}>{log.title}</div>
      {log.detail ? (
        <div className="mt-0.5 whitespace-pre-wrap break-words font-mono text-micro leading-relaxed text-muted-foreground">
          {log.detail}
        </div>
      ) : null}
    </div>
  );
}

interface LogGroup {
  key: string;
  turnId: string | null;
  turn: TurnRecord | undefined;
  color: AgentColor | null;
  logs: ExecutionLog[];
}

function groupLogs(filtered: ExecutionLog[], turns: TurnRecord[]): LogGroup[] {
  const turnById = new Map(turns.map((turn) => [turn.id, turn]));
  const groups: LogGroup[] = [];
  for (const log of filtered) {
    const turnId = log.turnId ?? null;
    const last = groups[groups.length - 1];
    if (last && last.turnId === turnId) {
      last.logs.push(log);
      if (!last.color && log.color) last.color = log.color;
    } else {
      groups.push({
        key: `${turnId ?? 'ungrouped'}-${groups.length}`,
        turnId,
        turn: turnId ? turnById.get(turnId) : undefined,
        color: log.color,
        logs: [log],
      });
    }
  }
  return groups;
}

function groupLabel(group: LogGroup): string {
  const color = group.turn?.color ?? group.color;
  const colorPart = color ? ` · ${colorLabel(color)}` : '';
  if (group.turn) return `Turn ${group.turn.turnNumber}${colorPart}`;
  return `Turn${colorPart}`;
}

export function ExecutionLogPanel() {
  const snapshot = useBenchmarkStore((state) => state.snapshot);
  const logs = snapshot?.logs ?? EMPTY_LOGS;
  const tournament = useBenchmarkStore((state) => state.tournament);
  const [filter, setFilter] = useState<LogFilter>('all');
  const [follow, setFollow] = useState(true);
  const [showJump, setShowJump] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const followRef = useRef(true);
  // stickToBottom is the effective auto-scroll switch: follow AND near-bottom.
  const stickToBottom = useRef(true);
  const prevFilteredCount = useRef(0);

  const filtered = useMemo(() => {
    if (filter === 'moves') return logs.filter((log) => MOVE_KINDS.has(kindOf(log)));
    if (filter === 'errors') return logs.filter((log) => ERROR_KINDS.has(kindOf(log)));
    return logs;
  }, [filter, logs]);

  const groups = useMemo(() => groupLogs(filtered, snapshot?.turns ?? []), [filtered, snapshot]);

  const scrollToBottom = () => {
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  };

  useEffect(() => {
    const previousCount = prevFilteredCount.current;
    prevFilteredCount.current = filtered.length;
    if (filtered.length <= previousCount) return;
    if (followRef.current && stickToBottom.current) {
      scrollToBottom();
      setShowJump(false);
    } else {
      setShowJump(true);
    }
  }, [filtered.length]);

  const toggleFollow = () => {
    const next = !follow;
    setFollow(next);
    followRef.current = next;
    if (next) {
      stickToBottom.current = true;
      setShowJump(false);
      requestAnimationFrame(scrollToBottom);
    } else {
      stickToBottom.current = false;
      const element = scrollRef.current;
      if (element && element.scrollHeight - element.scrollTop - element.clientHeight >= 48) {
        setShowJump(true);
      }
    }
  };

  const running = snapshot?.status === 'running' || tournament?.status === 'running';
  const paused = snapshot?.status === 'paused';
  const now = deriveNow(snapshot);

  return (
    <aside className="relative flex h-full min-h-[420px] flex-col border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
        <div className="flex items-center gap-2">
          <StatusDot tone={running ? 'live' : paused ? 'warning' : 'muted'} pulse={running} />
          <span className="micro-label text-foreground">Execution log</span>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" aria-pressed={follow} onClick={toggleFollow} className={cn(
            'focus-ring border px-2 py-1 font-mono text-micro uppercase tracking-[0.08em]',
            follow
              ? 'border-foreground bg-foreground text-background'
              : 'border-border text-muted-foreground hover:bg-secondary/50',
          )}>
            Follow {follow ? 'on' : 'off'}
          </button>
          <Badge variant="outline">{logs.length}</Badge>
        </div>
      </div>

      {/* Pinned "Now" banner: stays visible above the scroll area while running. */}
      <div className="border-b border-border bg-secondary/40 px-3 py-2">
        <div className="flex items-baseline gap-2">
          <span className="shrink-0 font-mono text-micro uppercase tracking-[0.14em] text-muted-foreground">Now</span>
          <span className="truncate text-caption font-medium leading-snug">{now.title}</span>
          {snapshot ? (
            <span className="ml-auto shrink-0 font-mono text-micro tabular-nums text-muted-foreground">
              {snapshot.turns.length} turns · ply {snapshot.currentState.ply}
            </span>
          ) : null}
        </div>
        {now.detail ? (
          <div className="mt-0.5 truncate font-mono text-micro text-muted-foreground">{now.detail}</div>
        ) : null}
      </div>

      <div className="grid grid-cols-3 border-b border-border">
        {(
          [
            ['all', 'All'],
            ['moves', 'Moves'],
            ['errors', 'Signals'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" className={cn(
            'focus-ring border-r border-border px-2 py-1.5 font-mono text-micro uppercase tracking-[0.08em] last:border-r-0',
            filter === id ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:bg-secondary/50',
          )} onClick={() => setFilter(id)}>
            {label}
          </button>
        ))}
      </div>

      <div className="relative min-h-0 flex-1">
        <div
          aria-live={follow ? 'polite' : undefined}
          aria-relevant="additions"
          ref={scrollRef}
          onScroll={(event) => {
            const element = event.currentTarget;
            const nearBottom = element.scrollHeight - element.scrollTop - element.clientHeight < 48;
            stickToBottom.current = followRef.current && nearBottom;
            if (nearBottom) setShowJump(false);
          }}
          className="log-scroll h-full overflow-y-auto"
        >
          {filtered.length ? (
            groups.map((group) =>
              group.turnId ? (
                <section key={group.key}>
                  <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-secondary/80 px-3 py-1.5 backdrop-blur-sm">
                    <ColorAvatar color={group.turn?.color ?? group.color} />
                    <span className="font-mono text-micro font-medium uppercase tracking-[0.1em]">{groupLabel(group)}</span>
                    <span className="ml-auto font-mono text-micro tabular-nums text-muted-foreground">
                      {group.logs.length} {group.logs.length === 1 ? 'entry' : 'entries'}
                    </span>
                  </div>
                  <div
                    className={cn(
                      'ml-3 border-l-2',
                      (group.turn?.color ?? group.color) === 'black' ? 'border-foreground' : 'border-foreground/30',
                    )}
                  >
                    {group.logs.map((log) => (
                      <LogRow key={log.id} log={log} />
                    ))}
                  </div>
                </section>
              ) : (
                <div key={group.key}>
                  {group.logs.map((log) => (
                    <LogRow key={log.id} log={log} />
                  ))}
                </div>
              ),
            )
          ) : logs.length ? (
            <EmptyState
              className="m-3"
              title="No matching entries"
              description="Change the filter to see the rest of the execution log."
            />
          ) : (
            <div className="m-3 border border-dashed border-border px-4 py-4">
              <div className="micro-label">How to watch</div>
              <div className="mt-3 flex flex-col gap-2.5">
                {[
                  ['1', 'Request sent', 'The agent receives the board and turn prompt.'],
                  ['2', 'Tool call received', 'The make_chess_move arguments arrive.'],
                  ['3', 'Validation result', 'Accepted, rejected or error is logged.'],
                ].map(([step, title, detail]) => (
                  <div key={step} className="flex items-start gap-2.5">
                    <span className="flex size-5 shrink-0 items-center justify-center border border-border bg-secondary font-mono text-micro tabular-nums">
                      {step}
                    </span>
                    <div>
                      <div className="text-caption font-medium leading-snug">{title}</div>
                      <div className="font-mono text-micro leading-relaxed text-muted-foreground">{detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {showJump ? (
          <button type="button" className="focus-ring absolute bottom-3 right-3 z-20 border border-foreground bg-foreground px-3 py-1.5 font-mono text-micro uppercase tracking-[0.08em] text-background shadow-[var(--shadow-sm)]" onClick={() => {
            stickToBottom.current = followRef.current;
            setShowJump(false);
            scrollToBottom();
          }}>
            Jump to latest
          </button>
        ) : null}
      </div>

      <div className="truncate border-t border-border px-3 py-2 font-mono text-micro text-muted-foreground" title="Only exposed text, tool arguments and validation results are recorded. Provider reasoning is never shown.">
        Exposed text, tool arguments and validation only — no provider reasoning shown.
      </div>
    </aside>
  );
}
