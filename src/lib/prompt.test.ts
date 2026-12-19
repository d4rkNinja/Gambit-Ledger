import { describe, expect, it } from 'vitest';
import { ChessSession, START_FEN } from '@/lib/chess';
import { buildSystemPrompt, buildTurnPrompt, moveFeedback } from '@/lib/prompt';
import { failureResponse, makeChessState, makeTurnContext, successResponse } from '@/test/fixtures';

function startContext() {
  const session = new ChessSession();
  return makeTurnContext({
    currentState: session.state,
    stateHistory: [...session.stateHistory],
    moveHistory: [...session.moveHistory],
  });
}

const OPENING = [
  ['e2', 'e4'],
  ['e7', 'e5'],
  ['g1', 'f3'],
  ['b8', 'c6'],
] as const;

describe('buildSystemPrompt', () => {
  it('embeds the assigned color and rules without any position or history', () => {
    const prompt = buildSystemPrompt('white');
    expect(prompt).toContain('Your assigned color is: white.');
    expect(prompt).toContain('You have access to exactly one tool: make_chess_move.');
    expect(prompt).not.toContain('{{');
    expect(prompt).not.toContain('### Game history');
    expect(prompt).not.toContain('0 | (start) |');
    expect(prompt).not.toContain(START_FEN);
  });

  it('omits past positions and moves after the game advances', () => {
    const session = new ChessSession();
    for (const [index, [from, to]] of OPENING.entries()) {
      expect(session.validateAndApply({ from, to }, `t-${index}`).ok).toBe(true);
    }
    const prompt = buildSystemPrompt('white');
    expect(prompt).toBe(buildSystemPrompt('white'));
    for (const state of session.stateHistory) {
      expect(prompt).not.toContain(state.fen);
    }
    expect(prompt).not.toContain('1 | e4 |');
    expect(prompt).not.toContain('4 | Nc6 |');
  });
});

describe('buildTurnPrompt', () => {
  it('describes the turn with the current position and no feedback', () => {
    const prompt = buildTurnPrompt('white', startContext());
    expect(prompt).toContain('It is your turn as white (ply 0).');
    expect(prompt).toContain('Call make_chess_move exactly once');
    expect(prompt).toContain(`- Current FEN: ${START_FEN}`);
    expect(prompt).toContain('- Side to move: white');
    expect(prompt).toContain('- Is your king currently in check: no');
    // Current board rendered exactly once.
    expect(prompt.match(/1  R N B Q K B N R/g)).toHaveLength(1);
    expect(prompt).not.toContain('was rejected');
  });

  it('sends only the current position, not earlier ones', () => {
    const session = new ChessSession();
    for (const [index, [from, to]] of OPENING.entries()) {
      expect(session.validateAndApply({ from, to }, `t-${index}`).ok).toBe(true);
    }
    const context = makeTurnContext({
      currentState: session.state,
      stateHistory: [...session.stateHistory],
      moveHistory: [...session.moveHistory],
    });
    const prompt = buildTurnPrompt('white', context);
    expect(prompt).toContain(`- Current FEN: ${session.fen}`);
    for (const state of session.stateHistory.slice(0, -1)) {
      expect(prompt).not.toContain(state.fen);
    }
  });

  it('reports check and metadata', () => {
    const context = makeTurnContext({
      assignedColor: 'black',
      currentState: makeChessState({
        fen: '4k3/8/8/8/8/8/4r3/4K3 w - e3 5 2',
        turn: 'white',
        isCheck: true,
      }),
    });
    const prompt = buildTurnPrompt('black', context);
    expect(prompt).toContain('En passant target: e3');
    expect(prompt).toContain('Half-move counter: 5');
    expect(prompt).toContain('Full-move counter: 2');
    expect(prompt).toContain('Is your king currently in check: yes');
    expect(prompt).toContain('king in check');
  });

  it('stamps the per-run signature and invites opening variety on the first move', () => {
    expect(buildTurnPrompt('white', startContext())).toContain('Run signature: test-run-signature.');
    expect(buildTurnPrompt('white', startContext())).toContain('first move of a fresh game');
    const later = buildTurnPrompt(
      'black',
      makeTurnContext({ currentState: makeChessState({ ply: 3 }), moveHistory: ['e4', 'e5', 'Nf3'] }),
    );
    expect(later).not.toContain('first move of a fresh game');
  });

  it('includes rejected attempt feedback', () => {
    const response = failureResponse('The move does not satisfy chess rules in this position.');
    const feedback = moveFeedback(2, { from: 'e2', to: 'e5' }, response);
    const prompt = buildTurnPrompt('white', startContext(), feedback);
    expect(prompt).toContain('Attempt 2 was rejected.');
    expect(prompt).toContain('{"from":"e2","to":"e5"}');
    expect(prompt).toContain(JSON.stringify(response));
    expect(prompt).toContain('The board is unchanged.');
  });

  it('includes a promotion in the attempted input', () => {
    const feedback = moveFeedback(1, { from: 'a7', to: 'a8', promotion: 'n' }, successResponse('a7', 'a8', 'a8=N'));
    expect(buildTurnPrompt('white', startContext(), feedback)).toContain(
      '{"from":"a7","to":"a8","promotion":"n"}',
    );
  });

  it('describes malformed arguments when nothing parsed', () => {
    const feedback = moveFeedback(1, null, failureResponse());
    expect(buildTurnPrompt('white', startContext(), feedback)).toContain(
      'Attempted tool input: malformed arguments.',
    );
  });

  it('surfaces a context warning in the turn prompt only', () => {
    const context = makeTurnContext({
      contextWarning: 'the prompt (~300 tokens) is too large for 200 tokens',
    });
    const turnPrompt = buildTurnPrompt('white', context);
    expect(turnPrompt).toContain('Context note: the prompt (~300 tokens) is too large for 200 tokens');
    expect(buildSystemPrompt('white')).not.toContain('Context note');
  });
});

describe('moveFeedback', () => {
  it('copies the parsed arguments', () => {
    const args = { from: 'e2', to: 'e4' };
    const feedback = moveFeedback(1, args, successResponse('e2', 'e4', 'e4'));
    args.to = 'e5';
    expect(feedback.arguments).toEqual({ from: 'e2', to: 'e4' });
    expect(feedback.attemptNumber).toBe(1);
  });
});
