import { describe, expect, it } from 'vitest';
import { BenchmarkEngine, contextBudgetWarning, estimateTokens, parseMoveInput } from '@/lib/engine';
import { MAX_OUTPUT_TOKENS_LIMIT } from '@/lib/agents';
import { START_FEN } from '@/lib/chess';
import type { BenchmarkSettings, BenchmarkSnapshot, MoveToolResponse } from '@/types';
import {
  createScriptedExecutorFactory,
  type ExecutorEntry,
  type ScriptStep,
} from '@/test/fakeExecutor';
import { makeAgentConfig, waitFor } from '@/test/fixtures';

interface EngineHarness {
  engine: BenchmarkEngine;
  entries: ExecutorEntry[];
  snapshots: BenchmarkSnapshot[];
}

function makeEngine(
  steps: ScriptStep[],
  options: {
    settings?: Partial<BenchmarkSettings>;
    white?: Parameters<typeof makeAgentConfig>[0];
    black?: Parameters<typeof makeAgentConfig>[0];
    initialFen?: string;
  } = {},
): EngineHarness {
  const { factory, entries } = createScriptedExecutorFactory(steps);
  const snapshots: BenchmarkSnapshot[] = [];
  const settings: BenchmarkSettings = {
    mode: 'single',
    startFen: START_FEN,
    maxPly: 1,
    gamesPerMatchup: 1,
    ...options.settings,
  };
  const engine = new BenchmarkEngine({
    benchmarkId: 'benchmark-test',
    mode: 'single',
    initialFen: options.initialFen ?? START_FEN,
    settings,
    agents: {
      white: makeAgentConfig({ id: 'agent-white', ...options.white }),
      black: makeAgentConfig({ id: 'agent-black', label: 'Black Agent', ...options.black }),
    },
    executorFactory: factory,
    onSnapshot: (snapshot) => snapshots.push(snapshot),
  });
  return { engine, entries, snapshots };
}

async function runToCompletion(harness: EngineHarness): Promise<void> {
  const done = harness.engine.waitForCompletion();
  harness.engine.start();
  await done;
}

describe('BenchmarkEngine lifecycle', () => {
  it('accepts a move, advances the turn, and records history', async () => {
    const harness = makeEngine([{ kind: 'tool', input: { from: 'e2', to: 'e4' } }]);
    await runToCompletion(harness);

    const snapshot = harness.engine.getSnapshot();
    expect(snapshot.status).toBe('completed');
    expect(snapshot.moves).toHaveLength(1);
    expect(snapshot.moves[0].san).toBe('e4');
    expect(snapshot.currentState.turn).toBe('black');
    expect(snapshot.stateHistory).toHaveLength(2);
    expect(snapshot.outcome?.reason).toBe('max-ply');
    expect(snapshot.record).not.toBeNull();
    expect(snapshot.record?.moves).toHaveLength(1);
    expect(snapshot.record?.stateHistory).toHaveLength(2);
    expect(harness.snapshots.length).toBeGreaterThan(1);
    expect(harness.snapshots.at(-1)?.status).toBe('completed');
  });

  it('sends only the current position to each agent, never past states', async () => {
    const harness = makeEngine(
      [
        { kind: 'tool', input: { from: 'e2', to: 'e4' } },
        { kind: 'tool', input: { from: 'e7', to: 'e5' } },
        { kind: 'tool', input: { from: 'g1', to: 'f3' } },
        { kind: 'tool', input: { from: 'b8', to: 'c6' } },
      ],
      { settings: { maxPly: 4 } },
    );
    await runToCompletion(harness);
    const turns = harness.engine.getSnapshot().turns;
    const whiteTurns = turns.filter((turn) => turn.color === 'white');
    expect(whiteTurns.length).toBeGreaterThan(1);
    // The system prompt is stable for the same color across turns.
    expect(whiteTurns[1].systemPrompt).toBe(whiteTurns[0].systemPrompt);
    for (const turn of turns) {
      expect(turn.systemPrompt).not.toContain('### Game history');
      expect(turn.systemPrompt).not.toContain('0 | (start) |');
      expect(turn.turnPrompt).toContain(`- Current FEN: ${turn.context.currentState.fen}`);
      for (const past of turn.context.stateHistory.slice(0, -1)) {
        expect(turn.systemPrompt).not.toContain(past.fen);
        expect(turn.turnPrompt).not.toContain(past.fen);
      }
    }
  });

  it('retries after an illegal move and keeps rejects out of history', async () => {
    const harness = makeEngine([
      { kind: 'tool', input: { from: 'e7', to: 'e5' } },
      { kind: 'tool', input: { from: 'e2', to: 'e4' } },
    ]);
    await runToCompletion(harness);

    const snapshot = harness.engine.getSnapshot();
    const turn = snapshot.turns[0];
    expect(turn.status).toBe('accepted');
    expect(turn.attempts).toHaveLength(2);
    expect(turn.attempts[0].failureKind).toBe('illegal-move');
    expect(turn.attempts[0].response?.valid).toBe(false);
    expect(turn.attempts[1].response?.valid).toBe(true);
    expect(turn.attempts[1].turnPrompt).toContain('was rejected');
    expect(turn.attempts[1].turnPrompt).toContain('rejectedThisTurn');

    // A rejected response carries the UNCHANGED state and the rejected history,
    // so the model can restore its plan instead of repeating the move.
    const firstResponse = turn.attempts[0].response;
    expect(firstResponse?.valid).toBe(false);
    if (firstResponse && !firstResponse.valid) {
      expect(firstResponse.state?.fen).toBe(START_FEN);
      expect(firstResponse.state?.lastMove).toBeNull();
      expect(firstResponse.attempted).toBe('e7e5');
      expect(firstResponse.rejectedThisTurn).toHaveLength(1);
      expect(firstResponse.rejectedThisTurn?.[0]).toMatchObject({ attempt: 1, move: 'e7e5' });
    }

    // An accepted response carries the resulting state.
    const acceptedResponse = turn.attempts[1].response;
    expect(acceptedResponse?.valid).toBe(true);
    if (acceptedResponse?.valid) {
      expect(acceptedResponse.state?.lastMove).toBe('e4');
      expect(acceptedResponse.state?.fen.split(' ')[0]).toContain('4P3');
      expect(acceptedResponse.state?.turn).toBe('black');
    }
    expect(snapshot.moves).toHaveLength(1);
    expect(snapshot.stateHistory).toHaveLength(2);
  });

  it('forfeits after exhausting the illegal attempt limit', async () => {
    const harness = makeEngine(
      [
        { kind: 'tool', input: { from: 'e7', to: 'e5' } },
        { kind: 'tool', input: { from: 'd7', to: 'd5' } },
      ],
      { settings: { maxPly: 10 }, white: { maxIllegalAttempts: 2 } },
    );
    await runToCompletion(harness);

    const snapshot = harness.engine.getSnapshot();
    expect(snapshot.outcome).toMatchObject({
      kind: 'benchmark',
      result: 'forfeit',
      winner: 'black',
      forfeitColor: 'white',
      reason: 'illegal-attempt-limit',
    });
    expect(snapshot.turns[0].status).toBe('failed');
    expect(snapshot.turns[0].attempts).toHaveLength(2);
    // Rejection history accumulates across attempts within the turn.
    const secondRejection = snapshot.turns[0].attempts[1].response;
    if (secondRejection && !secondRejection.valid) {
      expect(secondRejection.rejectedThisTurn).toHaveLength(2);
      expect(secondRejection.rejectedThisTurn?.map((entry) => entry.move)).toEqual(['e7e5', 'd7d5']);
    }
    expect(snapshot.moves).toHaveLength(0);
  });

  it('forfeits when the agent never calls the tool', async () => {
    const harness = makeEngine([{ kind: 'missing-tool-call' }], {
      settings: { maxPly: 10 },
      white: { maxIllegalAttempts: 1 },
    });
    await runToCompletion(harness);
    expect(harness.engine.getSnapshot().outcome).toMatchObject({
      result: 'forfeit',
      forfeitColor: 'white',
      reason: 'missing-tool-call',
    });
  });

  it('forfeits on a request timeout only after exhausting retries', async () => {
    const harness = makeEngine([{ kind: 'hang' }, { kind: 'hang' }], {
      settings: { maxPly: 10 },
      white: { requestTimeoutMs: 25, maxIllegalAttempts: 2 },
    });
    await runToCompletion(harness);
    const snapshot = harness.engine.getSnapshot();
    expect(snapshot.outcome).toMatchObject({ result: 'forfeit', reason: 'model-timeout' });
    expect(snapshot.turns[0].attempts).toHaveLength(2);
    expect(snapshot.turns[0].attempts[0].failureKind).toBe('timeout');
  });

  it('forfeits immediately on timeout when retryOnTimeout is off', async () => {
    const harness = makeEngine([{ kind: 'hang' }], {
      settings: { maxPly: 10 },
      white: { requestTimeoutMs: 25, maxIllegalAttempts: 7, retryOnTimeout: false },
    });
    await runToCompletion(harness);
    const snapshot = harness.engine.getSnapshot();
    expect(snapshot.outcome).toMatchObject({ result: 'forfeit', reason: 'model-timeout' });
    expect(snapshot.turns[0].attempts).toHaveLength(1);
  });

  it('retries the turn after an API failure instead of forfeiting', async () => {
    const harness = makeEngine(
      [
        { kind: 'error', error: 'api-error', message: 'upstream exploded' },
        { kind: 'tool', input: { from: 'e2', to: 'e4' } },
      ],
      { settings: { maxPly: 1 } },
    );
    await runToCompletion(harness);
    const snapshot = harness.engine.getSnapshot();
    expect(snapshot.moves).toHaveLength(1);
    expect(snapshot.moves[0].san).toBe('e4');
    expect(snapshot.turns[0].status).toBe('accepted');
    expect(snapshot.turns[0].attempts).toHaveLength(2);
    expect(snapshot.turns[0].attempts[0].failureKind).toBe('api-error');
    expect(snapshot.turns[0].attempts[1].turnPrompt).toContain('upstream exploded');
  });

  it('forfeits on an API failure only after exhausting all attempts', async () => {
    const harness = makeEngine(
      Array.from({ length: 7 }, () => ({
        kind: 'error' as const,
        error: 'api-error' as const,
        message: 'upstream exploded',
      })),
      { settings: { maxPly: 10 }, white: { maxIllegalAttempts: 7 } },
    );
    await runToCompletion(harness);
    const snapshot = harness.engine.getSnapshot();
    expect(snapshot.outcome).toMatchObject({ result: 'forfeit', reason: 'api-failure' });
    expect(snapshot.turns[0].attempts).toHaveLength(7);
    expect(snapshot.turns[0].attempts.at(-1)?.error).toContain('upstream exploded');
    expect(snapshot.turns[0].error).toBe('Maximum attempts exhausted.');
  });

  it('forfeits on the first API failure when retryOnApiError is off', async () => {
    const harness = makeEngine(
      [{ kind: 'error', error: 'api-error', message: 'upstream exploded' }],
      { settings: { maxPly: 10 }, white: { maxIllegalAttempts: 7, retryOnApiError: false } },
    );
    await runToCompletion(harness);
    const snapshot = harness.engine.getSnapshot();
    expect(snapshot.outcome).toMatchObject({ result: 'forfeit', reason: 'api-failure' });
    expect(snapshot.turns[0].attempts).toHaveLength(1);
    expect(snapshot.turns[0].error).toContain('upstream exploded');
  });

  it('raises the max output budget on each retry after an empty length truncation', async () => {
    const harness = makeEngine(
      [
        { kind: 'error', error: 'output-truncated', message: 'output budget exhausted' },
        { kind: 'tool', input: { from: 'e2', to: 'e4' } },
      ],
      { settings: { maxPly: 1 }, white: { maxOutputTokens: 4096, maxIllegalAttempts: 3 } },
    );
    await runToCompletion(harness);

    const snapshot = harness.engine.getSnapshot();
    expect(snapshot.moves).toHaveLength(1);
    expect(snapshot.turns[0].status).toBe('accepted');
    expect(snapshot.turns[0].attempts[0].failureKind).toBe('output-truncated');
    expect(harness.entries[0].request.config.maxOutputTokens).toBe(4096);
    expect(harness.entries[1].request.config.maxOutputTokens).toBe(8192);
  });

  it('forfeits after exhausting retries on repeated output truncation', async () => {
    const harness = makeEngine(
      [
        { kind: 'error', error: 'output-truncated' },
        { kind: 'error', error: 'output-truncated' },
      ],
      { settings: { maxPly: 10 }, white: { maxOutputTokens: 4096, maxIllegalAttempts: 2 } },
    );
    await runToCompletion(harness);

    const snapshot = harness.engine.getSnapshot();
    expect(snapshot.outcome).toMatchObject({
      result: 'forfeit',
      forfeitColor: 'white',
      reason: 'api-failure',
    });
    expect(snapshot.turns[0].attempts).toHaveLength(2);
    expect(harness.entries.map((entry) => entry.request.config.maxOutputTokens)).toEqual([4096, 8192]);
  });

  it('does not retry output truncation once the budget is at the limit', async () => {
    const harness = makeEngine([{ kind: 'error', error: 'output-truncated' }], {
      settings: { maxPly: 10 },
      white: { maxOutputTokens: MAX_OUTPUT_TOKENS_LIMIT, maxIllegalAttempts: 7 },
    });
    await runToCompletion(harness);

    const snapshot = harness.engine.getSnapshot();
    expect(snapshot.outcome).toMatchObject({ result: 'forfeit', reason: 'api-failure' });
    expect(snapshot.turns[0].attempts).toHaveLength(1);
  });

  it('retries after a max-turns failure, then accepts the move', async () => {
    const harness = makeEngine(
      [
        { kind: 'error', error: 'max-turns', message: 'Max turns (7) exceeded' },
        { kind: 'tool', input: { from: 'e2', to: 'e4' } },
      ],
      { settings: { maxPly: 1 } },
    );
    await runToCompletion(harness);
    const snapshot = harness.engine.getSnapshot();
    expect(snapshot.moves).toHaveLength(1);
    expect(snapshot.turns[0].attempts).toHaveLength(2);
    expect(snapshot.turns[0].attempts[0].failureKind).toBe('max-turns');
  });

  it('forfeits on the first max-turns failure when retryOnMaxTurns is off', async () => {
    const harness = makeEngine(
      [{ kind: 'error', error: 'max-turns', message: 'Max turns (7) exceeded' }],
      { settings: { maxPly: 10 }, white: { maxIllegalAttempts: 7, retryOnMaxTurns: false } },
    );
    await runToCompletion(harness);
    const snapshot = harness.engine.getSnapshot();
    expect(snapshot.outcome).toMatchObject({ result: 'forfeit', reason: 'api-failure' });
    expect(snapshot.turns[0].attempts).toHaveLength(1);
  });

  it('forfeits on context overflow', async () => {
    const harness = makeEngine([{ kind: 'error', error: 'context-overflow' }], {
      settings: { maxPly: 10 },
    });
    await runToCompletion(harness);
    expect(harness.engine.getSnapshot().outcome).toMatchObject({
      result: 'forfeit',
      reason: 'context-window-exhausted',
    });
  });

  it('finishes the in-flight turn, pauses, and resumes on request', async () => {
    const harness = makeEngine(
      [
        { kind: 'tool', input: { from: 'e2', to: 'e4' } },
        { kind: 'tool', input: { from: 'e7', to: 'e5' } },
      ],
      { settings: { maxPly: 2 } },
    );
    harness.engine.start();
    harness.engine.pause();
    await waitFor(() => harness.engine.getSnapshot().status === 'paused');
    expect(harness.engine.getSnapshot().moves).toHaveLength(1);

    const done = harness.engine.waitForCompletion();
    harness.engine.resume();
    await done;
    expect(harness.engine.getSnapshot().moves).toHaveLength(2);
  });

  it('plays exactly one turn in single-step mode', async () => {
    const harness = makeEngine(
      [
        { kind: 'tool', input: { from: 'e2', to: 'e4' } },
        { kind: 'tool', input: { from: 'e7', to: 'e5' } },
      ],
      { settings: { maxPly: 5 } },
    );
    harness.engine.step();
    await waitFor(() => harness.engine.getSnapshot().status === 'paused');
    expect(harness.engine.getSnapshot().moves).toHaveLength(1);

    harness.engine.stop();
    await harness.engine.waitForCompletion();
    const snapshot = harness.engine.getSnapshot();
    expect(snapshot.outcome?.reason).toBe('user-stopped');
    expect(snapshot.moves).toHaveLength(1);
  });

  it('stop cancels an in-flight turn without committing a move', async () => {
    const harness = makeEngine([{ kind: 'await-abort' }], { settings: { maxPly: 10 } });
    harness.engine.start();
    await waitFor(() => harness.engine.getSnapshot().turns.length === 1);
    harness.engine.stop();
    await harness.engine.waitForCompletion();

    const snapshot = harness.engine.getSnapshot();
    expect(snapshot.outcome).toMatchObject({ kind: 'aborted', reason: 'user-stopped' });
    expect(snapshot.moves).toHaveLength(0);
    expect(snapshot.stateHistory).toHaveLength(1);
    expect(snapshot.turns[0].status).toBe('aborted');
  });

  it('reports a repeated rejected move as a duplicate tool call', async () => {
    const harness = makeEngine(
      [
        { kind: 'tools', inputs: [{ from: 'e7', to: 'e5' }, { from: 'e7', to: 'e5' }] },
        { kind: 'tool', input: { from: 'e2', to: 'e4' } },
      ],
      { white: { maxIllegalAttempts: 2 } },
    );
    await runToCompletion(harness);
    const turn = harness.engine.getSnapshot().turns[0];
    expect(turn.attempts[0].failureKind).toBe('duplicate-tool-call');
    expect(turn.status).toBe('accepted');
  });

  it('ignores a second tool call after a successful move', async () => {
    const harness = makeEngine([
      { kind: 'tools', inputs: [{ from: 'e2', to: 'e4' }, { from: 'd2', to: 'd4' }] },
    ]);
    await runToCompletion(harness);
    const responses: MoveToolResponse[] = harness.entries[0].responses;
    expect(responses).toHaveLength(2);
    expect(responses[0].valid).toBe(true);
    expect(responses[1].valid).toBe(false);
    expect(harness.engine.getSnapshot().moves).toHaveLength(1);
    expect(harness.engine.getSnapshot().moves[0].san).toBe('e4');
  });

  it('feeds malformed arguments back as an invalid-arguments failure', async () => {
    const harness = makeEngine(
      [
        { kind: 'tool', input: { from: 'e2' } },
        { kind: 'tool', input: { from: 'e2', to: 'e4' } },
      ],
      { white: { maxIllegalAttempts: 2 } },
    );
    await runToCompletion(harness);
    const turn = harness.engine.getSnapshot().turns[0];
    expect(turn.attempts[0].failureKind).toBe('invalid-arguments');
    expect(turn.attempts[1].response?.valid).toBe(true);
  });

  it('records a request retry reported via onRetry and still accepts the move', async () => {
    const harness = makeEngine([{ kind: 'retry-tool', input: { from: 'e2', to: 'e4' } }], {
      white: { maxRequestRetries: 3, retryBackoffMs: 5 },
    });
    await runToCompletion(harness);

    const snapshot = harness.engine.getSnapshot();
    const turn = snapshot.turns[0];
    expect(turn.status).toBe('accepted');
    expect(snapshot.moves).toHaveLength(1);
    expect(snapshot.moves[0].san).toBe('e4');
    expect(turn.attempts[0].retryCount).toBe(1);
    expect(turn.attempts[0].retryDelaysMs).toEqual([5]);
    expect(harness.entries[0].retriesCalled).toEqual([
      { retryNumber: 1, maxRetries: 3, delayMs: 5, status: 429, message: 'rate limited' },
    ]);
    const retryLogs = snapshot.logs.filter((log) => log.kind === 'retry');
    expect(retryLogs).toHaveLength(1);
    expect(retryLogs[0]).toMatchObject({ color: 'white', turnId: turn.id });
    expect(retryLogs[0].title).toContain('Request retry 1/3');
    expect(retryLogs[0].detail).toContain('rate limited');
    expect(retryLogs[0].detail).toContain('5 ms');
  });

  it('keeps API keys out of snapshots and records', async () => {
    const harness = makeEngine([{ kind: 'tool', input: { from: 'e2', to: 'e4' } }]);
    await runToCompletion(harness);
    const snapshot = harness.engine.getSnapshot();
    expect(snapshot.agents.white).not.toHaveProperty('apiKey');
    expect(snapshot.record?.agents.white).not.toHaveProperty('apiKey');
    expect(JSON.stringify(snapshot.record)).not.toContain('sk-test-api-key');
  });
});

describe('context budget', () => {
  it('estimates tokens at roughly 4 chars per token', () => {
    expect(estimateTokens('12345678')).toBe(2);
    expect(estimateTokens('')).toBe(0);
  });

  it('warns only when the window cannot fit the prompt plus the reply', () => {
    const prompt = 'x'.repeat(4000); // ~1000 tokens
    expect(contextBudgetWarning(prompt, null, 4096)).toBeNull();
    expect(contextBudgetWarning(prompt, 4_000_000, 4096)).toBeNull();
    expect(contextBudgetWarning(prompt, 2000, 900)).toBeNull();
    const warning = contextBudgetWarning(prompt, 200, 100);
    expect(warning).toContain('exceeds the configured 200-token context window');
    expect(warning).toContain('The prompt is still sent unchanged');
  });

  it('warns when a small window cannot fit the current-position prompt, without truncating it', async () => {
    const harness = makeEngine(
      [
        { kind: 'tool', input: { from: 'e2', to: 'e4' } },
        { kind: 'tool', input: { from: 'e7', to: 'e5' } },
        { kind: 'tool', input: { from: 'g1', to: 'f3' } },
        { kind: 'tool', input: { from: 'b8', to: 'c6' } },
        { kind: 'tool', input: { from: 'f1', to: 'b5' } },
        { kind: 'tool', input: { from: 'b5', to: 'a4' } },
      ],
      { settings: { maxPly: 10 }, black: { contextWindowTokens: 1000, maxOutputTokens: 990 } },
    );
    await runToCompletion(harness);
    const snapshot = harness.engine.getSnapshot();
    const blackTurn = snapshot.turns.find((turn) => turn.color === 'black');
    expect(blackTurn).toBeDefined();
    // The audit record still keeps every position...
    expect(blackTurn!.context.stateHistory).toHaveLength(blackTurn!.plyAtStart + 1);
    expect(blackTurn!.context.stateHistory.at(-1)?.fen).toBe(
      snapshot.stateHistory[blackTurn!.plyAtStart]?.fen,
    );
    // ...but only the current position is sent to the model.
    expect(blackTurn!.context.contextWarning).toContain('context window');
    expect(blackTurn!.turnPrompt).toContain('Context note:');
    expect(blackTurn!.turnPrompt).toContain(`- Current FEN: ${blackTurn!.context.currentState.fen}`);
    expect(blackTurn!.systemPrompt).not.toContain('### Game history');
    expect(blackTurn!.systemPrompt).not.toContain('0 | (start) |');
    for (const past of blackTurn!.context.stateHistory.slice(0, -1)) {
      expect(blackTurn!.systemPrompt).not.toContain(past.fen);
      expect(blackTurn!.turnPrompt).not.toContain(past.fen);
    }
  });

  it('adds no warning for a large-window agent', async () => {
    const harness = makeEngine([{ kind: 'tool', input: { from: 'e2', to: 'e4' } }], {
      settings: { maxPly: 1 },
      white: { contextWindowTokens: 4_000_000 },
    });
    await runToCompletion(harness);
    const turn = harness.engine.getSnapshot().turns[0];
    expect(turn.context.contextWarning).toBeNull();
    expect(turn.context.stateHistory).toHaveLength(1);
  });
});

describe('parseMoveInput', () => {
  it('accepts well-formed move arguments', () => {
    expect(parseMoveInput({ from: 'e2', to: 'e4' })).toEqual({ from: 'e2', to: 'e4' });
    expect(parseMoveInput({ from: 'a7', to: 'a8', promotion: 'q' })).toEqual({
      from: 'a7',
      to: 'a8',
      promotion: 'q',
    });
  });

  it('rejects malformed arguments', () => {
    expect(parseMoveInput(null)).toBeNull();
    expect(parseMoveInput([])).toBeNull();
    expect(parseMoveInput('e2e4')).toBeNull();
    expect(parseMoveInput({ from: 'e2' })).toBeNull();
    expect(parseMoveInput({ from: 'e9', to: 'e4' })).toBeNull();
    expect(parseMoveInput({ from: 'e2', to: 'e4', promotion: 'k' })).toBeNull();
    expect(parseMoveInput({ from: 'e2', to: 'e4', extra: true })).toBeNull();
  });
});
