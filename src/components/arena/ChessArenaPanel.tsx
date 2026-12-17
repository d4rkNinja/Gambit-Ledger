import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clapperboard,
  History,
  Radio,
} from 'lucide-react';
import { useMemo, useState, type CSSProperties } from 'react';
import { Chessboard } from 'react-chessboard';
import { AgentColorDot } from '@/components/common/AgentColorDot';
import { EmptyState } from '@/components/common/EmptyState';
import { OutcomeBanner } from '@/components/common/OutcomeBanner';
import { PieceGlyph } from '@/components/common/PieceGlyph';
import { StatusDot } from '@/components/common/StatusDot';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { themePalette } from '@/design/tokens';
import { selfPlayAgent, toAgentSnapshot } from '@/lib/agents';
import { ReplayVideoDialog, sourceFromGame } from '@/components/arena/ReplayVideoDialog';
import { capturedPieces, ChessSession, parseFen, START_FEN } from '@/lib/chess';
import { cn, formatDuration } from '@/lib/utils';
import { useBenchmarkStore } from '@/store/benchmarkStore';
import type { AgentColor, AgentSnapshot, ChessState, TurnRecord } from '@/types';

const PIECE_VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

function material(board: (string | null)[][]): { white: number; black: number } {
  let white = 0;
  let black = 0;
  for (const rank of board) {
    for (const piece of rank) {
      if (!piece) continue;
      const value = PIECE_VALUES[piece.toLowerCase()] ?? 0;
      if (piece === piece.toUpperCase()) white += value;
      else black += value;
    }
  }
  return { white, black };
}

function kingSquare(state: ChessState): string | null {
  const target = state.turn === 'white' ? 'K' : 'k';
  for (let row = 0; row < state.board.length; row += 1) {
    for (let column = 0; column < state.board[row].length; column += 1) {
      if (state.board[row][column] === target) {
        return `${String.fromCharCode(97 + column)}${8 - row}`;
      }
    }
  }
  return null;
}

interface PlayerMetrics {
  lastLatencyMs: number | null;
  acceptedMoves: number;
  rejectedCount: number;
  validityRate: number | null;
  totalTokens: number | null;
}

// Rejected attempts: an attempt produced a tool call that was turned away
// (response.valid === false / failureKind set) or a non-illegal attempt-level
// failure (no tool call, timeout, api error, ...). `illegal` moves surface as
// the former. Validity = accepted moves / attempts that produced tool calls.
function playerMetrics(turns: TurnRecord[], color: AgentColor): PlayerMetrics {
  const mine = turns.filter((turn) => turn.color === color);
  let rejectedCount = 0;
  let attemptsWithToolCalls = 0;
  let totalTokens: number | null = null;

  for (const turn of mine) {
    if (turn.usage.totalTokens != null) {
      totalTokens = (totalTokens ?? 0) + turn.usage.totalTokens;
    }
    for (const attempt of turn.attempts) {
      const outcomes = attempt.toolCallOutcomes ?? [];
      const producedToolCalls =
        attempt.toolCallCount > 0 || outcomes.length > 0 || attempt.response != null;
      if (producedToolCalls) attemptsWithToolCalls += 1;

      const outcomeRejected = outcomes.some(
        (outcome) => !outcome.response.valid || outcome.failureKind != null,
      );
      if (outcomeRejected || (attempt.response?.valid === false) || attempt.failureKind != null) {
        rejectedCount += 1;
      }
    }
  }

  const acceptedMoves = mine.filter((turn) => turn.acceptedMove != null).length;
  const validityRate =
    attemptsWithToolCalls > 0 ? acceptedMoves / attemptsWithToolCalls : null;

  return {
    lastLatencyMs: mine.at(-1)?.latencyMs ?? null,
    acceptedMoves,
    rejectedCount,
    validityRate,
    totalTokens,
  };
}

function PlayerStrip({
  color,
  agent,
  active,
  thinking,
  captured,
  advantage,
  metrics,
}: {
  color: AgentColor;
  agent: AgentSnapshot;
  active: boolean;
  thinking: boolean;
  captured: string[];
  advantage: number;
  metrics: PlayerMetrics;
}) {
  const validityLabel =
    metrics.validityRate == null ? 'n/a' : `${Math.round(metrics.validityRate * 100)}%`;
  const tokensLabel =
    metrics.totalTokens == null ? 'tokens n/a' : `${metrics.totalTokens.toLocaleString()} tok`;

  return (
    <div className={cn('flex items-center gap-2 border border-border bg-card px-2.5 py-2', active && 'border-foreground/30 bg-secondary/40')}>
      <AgentColorDot color={color} className="size-6 text-micro" />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-label font-medium">{agent.label}</span>
          {advantage > 0 ? (
            <span className="font-mono text-micro text-muted-foreground">+{advantage}</span>
          ) : null}
        </div>
        <div className="truncate font-mono text-micro text-muted-foreground">{agent.model}</div>
        <div className="mt-0.5 flex flex-wrap gap-x-2 font-mono text-micro text-muted-foreground">
          <span>last {formatDuration(metrics.lastLatencyMs)}</span>
          <span>moves {metrics.acceptedMoves}</span>
          <span>rej {metrics.rejectedCount}</span>
          <span>valid {validityLabel}</span>
          <span>{tokensLabel}</span>
        </div>
      </div>
      <div className="flex max-w-[38%] flex-wrap justify-end gap-0">
        {captured.map((piece, index) => (
          <PieceGlyph key={`${piece}-${index}`} piece={piece} className="size-3.5 text-[13px] opacity-70" />
        ))}
      </div>
      <div className="flex w-16 shrink-0 justify-end">
        {thinking ? (
          <span className="flex items-center gap-1 font-mono text-micro uppercase tracking-[0.08em] text-muted-foreground">
            <StatusDot tone="live" pulse /> thinking
          </span>
        ) : active ? (
          <span className="flex items-center gap-1 font-mono text-micro uppercase tracking-[0.08em] text-muted-foreground">
            <StatusDot tone="live" /> to move
          </span>
        ) : (
          <span className="font-mono text-micro uppercase tracking-[0.08em] text-muted-foreground/60">waiting</span>
        )}
      </div>
    </div>
  );
}

export function ChessArenaPanel() {
  const snapshot = useBenchmarkStore((state) => state.snapshot);
  const tournament = useBenchmarkStore((state) => state.tournament);
  const settings = useBenchmarkStore((state) => state.settings);
  const agents = useBenchmarkStore((state) => state.agents);
  const replayRecord = useBenchmarkStore((state) => state.replayRecord);
  const replayPly = useBenchmarkStore((state) => state.replayPly);
  const boardOrientation = useBenchmarkStore((state) => state.boardOrientation);
  const setBoardOrientation = useBenchmarkStore((state) => state.setBoardOrientation);
  const setReplayPly = useBenchmarkStore((state) => state.setReplayPly);
  const exitReplay = useBenchmarkStore((state) => state.exitReplay);

  const preview = useMemo(() => {
    try {
      return new ChessSession(settings.startFen).state;
    } catch {
      return null;
    }
  }, [settings.startFen]);
  const fallback = useMemo(() => new ChessSession(START_FEN).state, []);

  const stateHistory = replayRecord?.stateHistory ?? snapshot?.stateHistory ?? [];
  const maxPly = Math.max(0, stateHistory.length - 1);
  const currentPly = replayPly == null ? maxPly : Math.max(0, Math.min(replayPly, maxPly));
  const displayState = stateHistory[currentPly] ?? preview ?? fallback;
  const moves = replayRecord?.moves ?? snapshot?.moves ?? [];
  const displayedMoves = moves.slice(0, currentPly);
  const outcome = replayRecord?.outcome ?? snapshot?.outcome ?? null;
  const meta = parseFen(displayState.fen);
  const materialCount = material(displayState.board);
  const captured = capturedPieces(displayedMoves);
  const turns = replayRecord?.turns ?? snapshot?.turns ?? [];
  const metricsByColor = useMemo<Record<AgentColor, PlayerMetrics>>(
    () => ({ white: playerMetrics(turns, 'white'), black: playerMetrics(turns, 'black') }),
    [turns],
  );
  const isRunning = snapshot?.status === 'running' && !replayRecord && replayPly == null;
  const lastMoveRecord = currentPly > 0 ? moves[currentPly - 1] : undefined;
  const lastMoveLabel = lastMoveRecord
    ? `${lastMoveRecord.color === 'white' ? 'White' : 'Black'} played ${lastMoveRecord.san}`
    : 'No moves yet';
  const reviewing = replayPly != null;
  const hasRun = !!snapshot || !!replayRecord;
  const live = !reviewing && hasRun;
  const agentsForDisplay = useMemo<Record<AgentColor, AgentSnapshot>>(() => {
    if (replayRecord) return replayRecord.agents;
    if (snapshot) return snapshot.agents;
    if (settings.mode === 'self-play') {
      return {
        white: toAgentSnapshot(selfPlayAgent(agents.white, 'white')),
        black: toAgentSnapshot(selfPlayAgent(agents.white, 'black')),
      };
    }
    return {
      white: toAgentSnapshot(agents.white),
      black: toAgentSnapshot(agents.black),
    };
  }, [agents, replayRecord, settings.mode, snapshot]);

  const palette = themePalette();

  // Replay-video entry point: available once the game has terminated
  // (live outcome, or a saved record being reviewed).
  const [videoOpen, setVideoOpen] = useState(false);
  const videoSource = useMemo(() => {
    const sourceMoves = replayRecord?.moves ?? snapshot?.moves;
    const sourceHistory = replayRecord?.stateHistory ?? snapshot?.stateHistory;
    const sourceOutcome = outcome;
    const sourceAgents = replayRecord?.agents ?? snapshot?.agents;
    if (!sourceMoves || !sourceHistory || !sourceAgents || !sourceOutcome) return null;
    if (sourceHistory.length < 2 || sourceMoves.length === 0) return null;
    return sourceFromGame({
      stateHistory: sourceHistory,
      moves: sourceMoves,
      outcome: sourceOutcome,
      whiteLabel: sourceAgents.white.label,
      blackLabel: sourceAgents.black.label,
      whiteModel: sourceAgents.white.model,
      blackModel: sourceAgents.black.model,
    });
  }, [outcome, replayRecord, snapshot]);
  const squareStyles = useMemo(() => {
    const styles: Record<string, CSSProperties> = {};
    if (displayState.lastMove) {
      styles[displayState.lastMove.from] = { backgroundColor: palette.boardHighlight };
      styles[displayState.lastMove.to] = { backgroundColor: palette.boardHighlight };
    }
    if (displayState.isCheck) {
      const square = kingSquare(displayState);
      if (square) {
        styles[square] = {
          ...(styles[square] ?? {}),
          backgroundColor: 'rgba(142,47,47,0.30)',
          boxShadow: 'inset 0 0 0 2px rgba(142,47,47,0.66)',
        };
      }
    }
    return styles;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayState, palette.boardHighlight]);

  const activeColor = displayState.turn;
  const whiteAdvantage = materialCount.white - materialCount.black;
  const topColor: AgentColor = boardOrientation === 'white' ? 'black' : 'white';
  const bottomColor: AgentColor = boardOrientation === 'white' ? 'white' : 'black';
  const currentTournamentGame = tournament?.status === 'running' ? tournament.schedule[tournament.currentGameIndex] : null;

  function go(delta: number) {
    setReplayPly(Math.max(0, Math.min(maxPly, currentPly + delta)));
  }

  return (
    <section className="flex min-w-0 flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
        <div className="flex min-w-0 items-center gap-2">
          <Badge variant={live ? 'default' : 'outline'}>
            {live ? 'Live' : replayRecord ? 'Replay' : reviewing ? 'Review' : 'Preview'}
          </Badge>
          <span className="font-mono text-micro uppercase tracking-[0.08em] text-muted-foreground">
            {currentTournamentGame
              ? `Tournament game ${tournament!.currentGameIndex + 1}/${tournament!.schedule.length}`
              : `Ply ${currentPly}/${maxPly} · move ${meta.fullmoveNumber}`}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setBoardOrientation(boardOrientation === 'white' ? 'black' : 'white')}
          >
            <ArrowUpDown />
            {boardOrientation === 'white' ? 'White view' : 'Black view'}
          </Button>
          {replayRecord ? (
            <Button variant="ghost" size="sm" onClick={exitReplay}>
              Close replay
            </Button>
          ) : null}
        </div>
      </div>

      <div className="mx-auto w-full max-w-[680px] lg:max-w-[min(680px,calc(100dvh-360px))] min-w-0">
        <PlayerStrip
          color={topColor}
          agent={agentsForDisplay[topColor]}
          active={activeColor === topColor && (currentPly < maxPly || !outcome)}
          thinking={isRunning && activeColor === topColor}
          captured={captured[topColor]}
          advantage={topColor === 'white' ? whiteAdvantage : -whiteAdvantage}
          metrics={metricsByColor[topColor]}
        />
        <div className="board-frame mt-1.5">
          <Chessboard
            options={{
              position: displayState.fen,
              boardOrientation,
              allowDragging: false,
              allowDrawingArrows: false,
              showNotation: true,
              showAnimations: true,
              animationDurationInMs: 220,
              squareStyles,
              darkSquareStyle: { backgroundColor: palette.boardDark },
              lightSquareStyle: { backgroundColor: palette.boardLight },
              darkSquareNotationStyle: { color: palette.boardNotationLight, fontSize: '9px', fontWeight: 600 },
              lightSquareNotationStyle: { color: palette.boardNotationDark, fontSize: '9px', fontWeight: 600 },
              boardStyle: { borderRadius: 0 },
            }}
          />
        </div>
        <PlayerStrip
          color={bottomColor}
          agent={agentsForDisplay[bottomColor]}
          active={activeColor === bottomColor && (currentPly < maxPly || !outcome)}
          thinking={isRunning && activeColor === bottomColor}
          captured={captured[bottomColor]}
          advantage={bottomColor === 'white' ? whiteAdvantage : -whiteAdvantage}
          metrics={metricsByColor[bottomColor]}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border border-border bg-card px-2 py-1.5">
        <div className="flex items-center gap-0.5">
          <Button variant="ghost" size="icon-sm" onClick={() => setReplayPly(0)} disabled={currentPly === 0} aria-label="First position">
            <ChevronsLeft />
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={() => go(-1)} disabled={currentPly === 0} aria-label="Previous position">
            <ChevronLeft />
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={() => go(1)} disabled={currentPly >= maxPly} aria-label="Next position">
            <ChevronRight />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => (replayRecord ? setReplayPly(maxPly) : setReplayPly(null))}
            aria-label="Latest position"
          >
            <ChevronsRight />
          </Button>
          {reviewing && !replayRecord ? (
            <Button variant="outline" size="sm" onClick={() => setReplayPly(null)}>
              <Radio /> Live
            </Button>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-micro uppercase tracking-[0.06em] text-muted-foreground">
          <span className="flex items-center gap-1">
            <History className="size-3" />
            {lastMoveLabel}
          </span>
          {displayState.isCheck ? (
            <span className="text-destructive">King in check</span>
          ) : null}
          <span>{formatDuration(snapshot?.turns.at(-1)?.latencyMs)}</span>
          <span>{displayState.turn === 'white' ? 'White' : 'Black'} to move</span>
        </div>
      </div>

      <OutcomeBanner outcome={outcome} />

      {videoSource ? (
        <div className="flex items-center gap-2">
          <Button type="button" size="sm" onClick={() => setVideoOpen(true)}>
            <Clapperboard />
            Watch replay video
          </Button>
          <span className="font-mono text-micro text-muted-foreground">
            {videoSource.moves.length} plies · 500ms per move · downloadable
          </span>
        </div>
      ) : null}

      <ReplayVideoDialog source={videoSource} open={videoOpen} onOpenChange={setVideoOpen} />

      {snapshot?.error ? <Alert className="px-3">{snapshot.error}</Alert> : null}

      {!snapshot && !replayRecord ? (
        <EmptyState
          title="Waiting for a benchmark"
          description="Configure two agents and start a match. The board will update only when an agent's tool call is validated and accepted."
        />
      ) : null}
    </section>
  );
}
