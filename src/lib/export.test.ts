import { describe, expect, it } from 'vitest';
import { ChessSession } from '@/lib/chess';
import {
  buildCsvExport,
  buildExport,
  buildHtmlExport,
  buildJsonExport,
  buildPgnExport,
} from '@/lib/export';
import type { BenchmarkOutcome, BenchmarkRecord } from '@/types';
import {
  makeAgentSnapshot,
  makeAttempt,
  makeBenchmarkRecord,
  makeTurn,
  makeUsage,
  successResponse,
} from '@/test/fixtures';

const CHECKMATE: BenchmarkOutcome = {
  kind: 'chess',
  result: 'black',
  winner: 'black',
  reason: 'checkmate',
  detail: 'Black delivered checkmate.',
};

function foolMateRecord(overrides: Partial<BenchmarkRecord> = {}): BenchmarkRecord {
  const session = new ChessSession();
  for (const [from, to] of [
    ['f2', 'f3'],
    ['e7', 'e5'],
    ['g2', 'g4'],
    ['d8', 'h4'],
  ]) {
    const result = session.validateAndApply({ from, to }, `turn-${session.ply + 1}`);
    if (!result.ok) throw new Error(result.reason);
  }
  const moves = session.moves;
  const priced = { inputPricePerMillion: 2, outputPricePerMillion: 4 };
  const turns = [
    makeTurn({
      id: 'turn-1',
      plyAtStart: 0,
      turnNumber: 1,
      color: 'white',
      latencyMs: 120,
      timeToFirstToolCallMs: 30,
      attempts: [
        makeAttempt({
          attemptNumber: 1,
          toolCallCount: 1,
          response: successResponse('f2', 'f3', 'f3'),
          usage: makeUsage({ inputTokens: 1_000_000, outputTokens: 0, totalTokens: 1_000_000 }),
        }),
      ],
      acceptedMove: moves[0],
    }),
    makeTurn({
      id: 'turn-2',
      plyAtStart: 1,
      turnNumber: 1,
      color: 'black',
      latencyMs: 90,
      timeToFirstToolCallMs: 20,
      attempts: [
        makeAttempt({
          attemptNumber: 1,
          toolCallCount: 1,
          response: successResponse('e7', 'e5', 'e5'),
          usage: makeUsage({ inputTokens: 500_000, outputTokens: 0, totalTokens: 500_000 }),
        }),
      ],
      acceptedMove: moves[1],
    }),
  ];
  return makeBenchmarkRecord({
    moves,
    stateHistory: [...session.stateHistory],
    finalFen: session.fen,
    outcome: CHECKMATE,
    turns,
    agents: {
      white: makeAgentSnapshot({ ...priced }),
      black: makeAgentSnapshot({ id: 'agent-black', label: 'Black Agent', ...priced }),
    },
    ...overrides,
  });
}

describe('JSON export', () => {
  it('wraps the record in the export envelope without secrets', () => {
    const record = foolMateRecord();
    (record.agents.white as unknown as Record<string, unknown>).apiKey = 'sk-json-secret-12345678';
    record.turns[0].error = 'failed with sk-turn-secret-12345678';
    const bundle = buildJsonExport(record);
    expect(bundle.filename).toBe('gambit-benchmar.json');
    expect(bundle.mimeType).toBe('application/json');
    const payload = JSON.parse(bundle.content);
    expect(payload.format).toBe('gambit-ledger-benchmark');
    expect(payload.version).toBe(1);
    expect(payload.benchmark.id).toBe(record.id);
    expect(bundle.content).not.toContain('sk-json-secret');
    expect(bundle.content).not.toContain('sk-turn-secret');
    expect(bundle.content).not.toContain('apiKey');
  });
});

describe('CSV export', () => {
  const HEADER = [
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
  ].join(',');

  it('emits the documented header and one row per attempt', () => {
    const bundle = buildCsvExport(foolMateRecord());
    const lines = bundle.content.split('\n');
    expect(bundle.filename).toBe('gambit-benchmar.csv');
    expect(lines[0]).toBe(HEADER);
    expect(lines).toHaveLength(3);
    const first = lines[1].split(',');
    expect(first[0]).toBe('benchmark-1234abcd');
    expect(first[3]).toBe('white');
    expect(first[9]).toBe('f3');
    expect(first[13]).toBe('true');
    expect(first[15]).toBe('120');
    expect(first.at(-1)).toBe('2');
    const second = lines[2].split(',');
    expect(second.at(-1)).toBe('1');
  });

  it('leaves unavailable metrics empty instead of zero', () => {
    const record = foolMateRecord({ turns: [makeTurn({ attempts: [], usage: makeUsage(), latencyMs: null })] });
    const row = buildCsvExport(record).content.split('\n')[1].split(',');
    expect(row[11]).toBe('');
    expect(row[13]).toBe('');
    expect(row[17]).toBe('');
    expect(row.at(-1)).toBe('');
  });
});

describe('PGN export', () => {
  it('includes benchmark headers and the move text', () => {
    const bundle = buildPgnExport(foolMateRecord());
    expect(bundle.filename).toBe('gambit-benchmar.pgn');
    expect(bundle.content).toContain('[Event "Gambit Ledger AI Chess Reasoning Benchmark"]');
    expect(bundle.content).toContain('[Result "0-1"]');
    expect(bundle.content).toContain('[Termination "checkmate"]');
    expect(bundle.content).toContain('[BenchmarkID "benchmark-1234abcd"]');
    expect(bundle.content).toContain('1. f3 e5 2. g4 Qh4#');
    expect(bundle.content).not.toContain('[SetUp "1"]');
  });

  it('adds SetUp and FEN headers for a custom starting position', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const bundle = buildPgnExport(foolMateRecord({ initialFen: fen, moves: [] }));
    expect(bundle.content).toContain('[SetUp "1"]');
    expect(bundle.content).toContain(`[FEN "${fen}"]`);
  });
});

describe('HTML export', () => {
  it('renders a readable report and escapes untrusted text', () => {
    const record = foolMateRecord();
    record.outcome = { ...CHECKMATE, detail: '<script>alert("x")</script>' };
    (record.agents.white as unknown as Record<string, unknown>).apiKey = 'sk-html-secret-12345678';
    const bundle = buildHtmlExport(record);
    expect(bundle.filename).toBe('gambit-benchmar.html');
    expect(bundle.mimeType).toBe('text/html;charset=utf-8');
    expect(bundle.content.startsWith('<!doctype html>')).toBe(true);
    expect(bundle.content).toContain('Black wins · checkmate');
    expect(bundle.content).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
    expect(bundle.content).not.toContain('<script>');
    expect(bundle.content).not.toContain('sk-html-secret');
    expect(bundle.content).toContain('1. f3 e5 2. g4 Qh4#');
    expect(bundle.content).toContain('White Agent');
    expect(bundle.content).toContain('Black Agent');
  });
});

describe('buildExport', () => {
  it('dispatches on the requested format', () => {
    const record = foolMateRecord();
    expect(buildExport(record, 'json').filename).toMatch(/\.json$/);
    expect(buildExport(record, 'csv').filename).toMatch(/\.csv$/);
    expect(buildExport(record, 'pgn').filename).toMatch(/\.pgn$/);
    expect(buildExport(record, 'html').filename).toMatch(/\.html$/);
  });
});
