import { Chess } from 'chess.js';
import { estimateCost } from '@/lib/metrics';
import { sanitizeBenchmarkRecord } from '@/lib/persistence';
import { formatDuration, formatNumber, formatPercent, formatUsd } from '@/lib/utils';
import {
  BENCHMARK_FORMAT_VERSION,
  type AgentColor,
  type AgentMetrics,
  type AgentSnapshot,
  type BenchmarkRecord,
  type BenchmarkExport,
} from '@/types';

export type ExportFormat = 'json' | 'csv' | 'pgn' | 'html';

export interface ExportBundle {
  filename: string;
  mimeType: string;
  content: string;
}

function fileStem(record: BenchmarkRecord): string {
  return `gambit-${record.id.slice(0, 8)}`;
}

export function buildJsonExport(record: BenchmarkRecord): ExportBundle {
  const payload: BenchmarkExport = {
    format: 'gambit-ledger-benchmark',
    version: BENCHMARK_FORMAT_VERSION,
    exportedAt: Date.now(),
    benchmark: sanitizeBenchmarkRecord(record),
  };
  return {
    filename: `${fileStem(record)}.json`,
    mimeType: 'application/json',
    content: JSON.stringify(payload, null, 2),
  };
}

function csvCell(value: unknown): string {
  const text = value == null ? '' : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function buildCsvExport(record: BenchmarkRecord): ExportBundle {
  const header = [
    'benchmark_id',
    'timestamp',
    'mode',
    'color',
    'agent_label',
    'model',
    'ply',
    'turn_number',
    'turn_status',
    'move_san',
    'move_uci',
    'attempt_number',
    'tool_call_count',
    'valid',
    'failure_kind',
    'latency_ms',
    'time_to_first_tool_call_ms',
    'input_tokens',
    'output_tokens',
    'reasoning_tokens',
    'cached_input_tokens',
    'estimated_attempt_cost_usd',
  ];
  const rows: unknown[][] = [header];
  for (const turn of record.turns) {
    const agent = record.agents[turn.color];
    const attempts = turn.attempts.length ? turn.attempts : [null];
    for (const attempt of attempts) {
      const cost =
        attempt != null
          ? estimateCost({ ...agent, apiKey: '' }, attempt.usage)
          : estimateCost({ ...agent, apiKey: '' }, turn.usage);
      rows.push([
        record.id,
        new Date(record.timestamp).toISOString(),
        record.mode,
        turn.color,
        agent.label,
        agent.model,
        turn.plyAtStart,
        turn.turnNumber,
        turn.status,
        turn.acceptedMove?.san ?? '',
        turn.acceptedMove?.uci ?? '',
        attempt?.attemptNumber ?? '',
        attempt?.toolCallCount ?? '',
        attempt?.response?.valid ?? '',
        attempt?.failureKind ?? '',
        turn.latencyMs,
        turn.timeToFirstToolCallMs,
        attempt?.usage.inputTokens ?? turn.usage.inputTokens,
        attempt?.usage.outputTokens ?? turn.usage.outputTokens,
        attempt?.usage.reasoningTokens ?? turn.usage.reasoningTokens,
        attempt?.usage.cachedInputTokens ?? turn.usage.cachedInputTokens,
        cost,
      ]);
    }
  }
  return {
    filename: `${fileStem(record)}.csv`,
    mimeType: 'text/csv;charset=utf-8',
    content: rows.map((row) => row.map(csvCell).join(',')).join('\n'),
  };
}

function pgnResult(record: BenchmarkRecord): string {
  if (record.outcome.kind !== 'chess') return '*';
  if (record.outcome.result === 'white') return '1-0';
  if (record.outcome.result === 'black') return '0-1';
  if (record.outcome.result === 'draw') return '1/2-1/2';
  return '*';
}

function pgnDate(timestamp: number): string {
  const date = new Date(timestamp);
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
}

export function buildPgnExport(record: BenchmarkRecord): ExportBundle {
  const game = new Chess(record.initialFen);
  for (const move of record.moves) game.move(move.san);
  const headers: Record<string, string> = {
    Event: 'Gambit Ledger AI Chess Reasoning Benchmark',
    Site: 'Local browser benchmark',
    Date: pgnDate(record.timestamp),
    Round: '1',
    White: `${record.agents.white.label} (${record.agents.white.model})`,
    Black: `${record.agents.black.label} (${record.agents.black.model})`,
    Result: pgnResult(record),
    Termination: record.outcome.kind === 'chess' ? record.outcome.reason : `benchmark: ${record.outcome.reason}`,
    BenchmarkID: record.id,
    Protocol: record.protocolVersion,
    PromptVersion: record.promptVersion,
    WhiteModel: record.agents.white.model,
    BlackModel: record.agents.black.model,
    BenchmarkOutcome: `${record.outcome.kind}/${record.outcome.result}`,
  };
  if (record.initialFen !== 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1') {
    headers.SetUp = '1';
    headers.FEN = record.initialFen;
  }
  for (const [key, value] of Object.entries(headers)) game.setHeader(key, value);
  return {
    filename: `${fileStem(record)}.pgn`,
    mimeType: 'application/x-chess-pgn;charset=utf-8',
    content: game.pgn({ maxWidth: 80, newline: '\n' }),
  };
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function agentName(color: AgentColor): string {
  return color === 'white' ? 'White' : 'Black';
}

function metricRows(metrics: AgentMetrics, agent: AgentSnapshot): Array<[string, string]> {
  return [
    ['Model', agent.model],
    ['Accepted moves', formatNumber(metrics.acceptedMoves)],
    ['Attempted tool calls', formatNumber(metrics.attemptedToolCalls)],
    ['Illegal moves', formatNumber(metrics.illegalMoves)],
    ['First-attempt validity', formatPercent(metrics.firstAttemptValidityRate)],
    ['Overall move validity', formatPercent(metrics.overallMoveValidityRate)],
    ['Avg. attempts per success', formatNumber(metrics.averageAttemptsPerSuccessfulMove, 2)],
    ['Repeated illegal moves', formatNumber(metrics.repeatedIllegalMoves)],
    ['Turns completed', formatNumber(metrics.turnsCompleted)],
    ['Avg. time to first tool call', formatDuration(metrics.averageTimeToFirstToolCallMs)],
    ['Avg. move latency', formatDuration(metrics.averageMoveLatencyMs)],
    ['Median move latency', formatDuration(metrics.medianMoveLatencyMs)],
    ['P95 move latency', formatDuration(metrics.p95MoveLatencyMs)],
    ['Longest turn', formatDuration(metrics.longestTurnMs)],
    ['Total execution', formatDuration(metrics.totalExecutionMs)],
    ['Input tokens', formatNumber(metrics.totalInputTokens)],
    ['Output tokens', formatNumber(metrics.totalOutputTokens)],
    ['Reasoning tokens', formatNumber(metrics.reasoningTokens)],
    ['Cached input tokens', formatNumber(metrics.cachedInputTokens)],
    ['Estimated cost', formatUsd(metrics.estimatedCostUsd)],
    ['Cost per successful move', formatUsd(metrics.costPerSuccessfulMoveUsd)],
    ['Tokens per turn', formatNumber(metrics.tokensPerTurn, 1)],
    ['Pieces captured', formatNumber(metrics.piecesCaptured)],
    ['Checks delivered', formatNumber(metrics.checksDelivered)],
    ['Castling events', formatNumber(metrics.castlingEvents)],
    ['Promotions', formatNumber(metrics.promotions)],
    ['En passant captures', formatNumber(metrics.enPassantCaptures)],
  ];
}

function outcomeHeadline(record: BenchmarkRecord): string {
  const { outcome } = record;
  if (outcome.kind === 'chess') {
    if (outcome.result === 'draw') return `Draw · ${outcome.reason}`;
    return `${outcome.result === 'white' ? 'White' : 'Black'} wins · ${outcome.reason}`;
  }
  if (outcome.kind === 'aborted') return `Stopped · ${outcome.reason}`;
  if (outcome.result === 'forfeit') {
    return `Benchmark forfeit · ${outcome.forfeitColor === 'white' ? 'White' : 'Black'} failed · ${outcome.reason}`;
  }
  return `Benchmark ended · ${outcome.reason}`;
}

export function buildHtmlExport(record: BenchmarkRecord): ExportBundle {
  const pgn = buildPgnExport(record).content;
  const moveRows: string[] = [];
  for (let index = 0; index < record.moves.length; index += 2) {
    const white = record.moves[index];
    const black = record.moves[index + 1];
    moveRows.push(
      `<tr><td class="num">${white?.moveNumber ?? ''}</td><td>${escapeHtml(white?.san ?? '')}</td><td>${escapeHtml(black?.san ?? '')}</td></tr>`,
    );
  }
  const turnRows = record.turns
    .map(
      (turn) => `<tr>
        <td class="num">${turn.plyAtStart + 1}</td>
        <td>${escapeHtml(agentName(turn.color))}</td>
        <td>${escapeHtml(record.agents[turn.color].model)}</td>
        <td>${escapeHtml(turn.status)}</td>
        <td>${escapeHtml(turn.acceptedMove?.san ?? '—')}</td>
        <td class="num">${turn.attempts.length}</td>
        <td class="num">${escapeHtml(formatDuration(turn.latencyMs))}</td>
        <td class="num">${escapeHtml(formatNumber(turn.usage.totalTokens))}</td>
      </tr>`,
    )
    .join('\n');
  const configRows = (['white', 'black'] as AgentColor[])
    .map((color) => {
      const agent = record.agents[color];
      return `<tr><td>${agentName(color)}</td><td>${escapeHtml(agent.label)}</td><td>${escapeHtml(agent.model)}</td><td class="url">${escapeHtml(agent.baseUrl)}</td><td>${escapeHtml(agent.reasoningEffort)}</td><td class="num">${agent.maxOutputTokens}</td><td class="num">${agent.maxIllegalAttempts}</td></tr>`;
    })
    .join('\n');

  const metricsMarkup = (['white', 'black'] as AgentColor[])
    .map((color) => {
      const rows = metricRows(record.metrics[color], record.agents[color])
        .map(([label, value]) => `<tr><td>${escapeHtml(label)}</td><td class="num">${escapeHtml(value)}</td></tr>`)
        .join('');
      return `<section class="panel"><h2>${agentName(color)} agent</h2><table>${rows}</table></section>`;
    })
    .join('\n');

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Gambit Ledger · ${escapeHtml(record.id)}</title>
<style>
:root{--paper:#f3f1eb;--ink:#171715;--muted:#716e66;--border:#d5d1c6;--card:#faf9f5}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:14px/1.5 Inter,ui-sans-serif,system-ui,sans-serif}
main{max-width:1120px;margin:0 auto;padding:48px 24px 80px}
header{border-bottom:1px solid var(--ink);padding-bottom:24px;margin-bottom:28px}
.kicker{font:10px/1 ui-monospace,monospace;letter-spacing:.16em;text-transform:uppercase;color:var(--muted)}
h1{font:400 clamp(32px,5vw,60px)/1.02 ui-serif,Georgia,serif;letter-spacing:-.04em;margin:18px 0 12px;max-width:840px}
h2{font:11px/1 ui-monospace,monospace;text-transform:uppercase;letter-spacing:.12em;margin:0 0 16px;color:var(--muted)}
.summary{display:grid;grid-template-columns:2fr 1fr 1fr;gap:1px;background:var(--border);border:1px solid var(--border);margin-bottom:28px}
.summary>div{background:var(--card);padding:18px}.summary strong{display:block;font-size:16px;font-weight:500}.summary span{color:var(--muted);font:10px/1.4 ui-monospace,monospace;text-transform:uppercase;letter-spacing:.08em}
.panel{background:var(--card);border:1px solid var(--border);padding:20px;margin-bottom:20px}
.metrics{display:grid;grid-template-columns:1fr 1fr;gap:20px}
table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #e7e4dc;padding:7px 4px;text-align:left;vertical-align:top}tr:last-child td{border-bottom:0}
.num{font-family:ui-monospace,monospace;font-variant-numeric:tabular-nums}.url{word-break:break-all;font-family:ui-monospace,monospace;font-size:12px}
pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#efede6;border:1px solid var(--border);padding:16px;font:11px/1.6 ui-monospace,monospace}
outcome{display:block;font:16px/1.4 ui-serif,Georgia,serif;margin-top:8px}
.note{color:var(--muted);font-size:12px;max-width:760px}
@media(max-width:760px){.summary,.metrics{grid-template-columns:1fr}main{padding:28px 14px 60px}}
</style>
</head>
<body>
<main>
<header>
<div class="kicker">Gambit Ledger · Chess Reasoning Benchmark Report</div>
<h1>${escapeHtml(outcomeHeadline(record))}</h1>
<div class="note">${escapeHtml(record.outcome.detail)}</div>
</header>
<section class="summary">
<div><span>Benchmark</span><strong>${escapeHtml(record.id)}</strong></div>
<div><span>Duration</span><strong>${escapeHtml(formatDuration(record.durationMs))}</strong></div>
<div><span>Plies</span><strong>${record.moves.length}</strong></div>
<div><span>White</span><strong>${escapeHtml(record.agents.white.label)} · ${escapeHtml(record.agents.white.model)}</strong></div>
<div><span>Black</span><strong>${escapeHtml(record.agents.black.label)} · ${escapeHtml(record.agents.black.model)}</strong></div>
<div><span>Timestamp</span><strong>${escapeHtml(new Date(record.timestamp).toLocaleString())}</strong></div>
</section>
<section class="panel"><h2>Protocol</h2><table>
<tr><td>Protocol version</td><td class="num">${escapeHtml(record.protocolVersion)}</td></tr>
<tr><td>Prompt version</td><td class="num">${escapeHtml(record.promptVersion)}</td></tr>
<tr><td>Initial FEN</td><td class="url">${escapeHtml(record.initialFen)}</td></tr>
<tr><td>Final FEN</td><td class="url">${escapeHtml(record.finalFen)}</td></tr>
<tr><td>Outcome</td><td>${escapeHtml(record.outcome.kind)} / ${escapeHtml(record.outcome.result)}</td></tr>
<tr><td>Termination</td><td>${escapeHtml(record.outcome.reason)}</td></tr>
</table>
<p class="note">Claimable threefold-repetition and fifty-move draws are auto-adjudicated for benchmark consistency. Benchmark forfeits are model or execution failures and are not recorded as chess checkmates.</p>
</section>
<section class="panel"><h2>Agent configuration</h2><table>
<tr><th>Color</th><th>Label</th><th>Model</th><th>Base URL</th><th>Reasoning</th><th>Max output</th><th>Max attempts</th></tr>
${configRows}
</table></section>
<section class="metrics">${metricsMarkup}</section>
<section class="panel"><h2>Accepted moves</h2><table><tr><th>#</th><th>White</th><th>Black</th></tr>${moveRows.join('\n')}</table></section>
<section class="panel"><h2>Turn telemetry</h2><table><tr><th>Ply</th><th>Agent</th><th>Model</th><th>Status</th><th>Move</th><th>Attempts</th><th>Latency</th><th>Tokens</th></tr>${turnRows}</table></section>
<section class="panel"><h2>PGN</h2><pre>${escapeHtml(pgn)}</pre></section>
<p class="note">Generated locally by Gambit Ledger. No API credentials are included in this report. Private model chain-of-thought is not available and is not represented here.</p>
</main>
</body>
</html>`;
  return {
    filename: `${fileStem(record)}.html`,
    mimeType: 'text/html;charset=utf-8',
    content: html,
  };
}

export function buildExport(record: BenchmarkRecord, format: ExportFormat): ExportBundle {
  if (format === 'csv') return buildCsvExport(record);
  if (format === 'pgn') return buildPgnExport(record);
  if (format === 'html') return buildHtmlExport(record);
  return buildJsonExport(record);
}
