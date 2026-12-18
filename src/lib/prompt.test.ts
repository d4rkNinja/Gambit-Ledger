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

describe('buildSystemPrompt', () => {
  it('embeds the assigned color, position and board', () => {
    const prompt = buildSystemPrompt('white', startContext());
    expect(prompt).toContain('Your assigned color is: white.');
    expect(prompt).toContain(`Current FEN: ${START_FEN}`);
    expect(prompt).toContain('8  r n b q k b n r');
    expect(prompt).toContain('1  R N B Q K B N R');
    expect(prompt).toContain('Castling rights: KQkq');
    expect(prompt).toContain('En passant target: none');
    expect(prompt).toContain('Half-move counter: 0');
    expect(prompt).toContain('Full-move counter: 1');
    expect(prompt).toContain('Is your king currently in check: no');
    expect(prompt).toContain('Complete chronological board history (1 positions, initial position first):');
    expect(prompt).toContain('Complete accepted move history (SAN):\n[]');
    expect(prompt).not.toContain('{{');
  });

  it('sends history as FEN lines and the board only once', () => {
    const prompt = buildSystemPrompt('white', startContext());
    expect(prompt).toContain(`0. ${START_FEN}`);
    // The current position is the only board matrix rendered.
    expect(prompt.match(/8  r n b q k b n r/g)).toHaveLength(1);
    expect(prompt).not.toContain('Current position (ChessState JSON)');
    expect(prompt).toContain('Side to move: white');
  });

  it('reports check, en passant and move history', () => {
    const context = makeTurnContext({
      assignedColor: 'black',
      currentState: makeChessState({
        fen: '4k3/8/8/8/8/8/4r3/4K3 w - e3 5 2',
        turn: 'white',
        isCheck: true,
      }),
      stateHistory: [makeChessState(), makeChessState({ ply: 1 })],
      moveHistory: ['e4'],
    });
    const prompt = buildSystemPrompt('black', context);
    expect(prompt).toContain('Your assigned color is: black.');
    expect(prompt).toContain('En passant target: e3');
    expect(prompt).toContain('Half-move counter: 5');
    expect(prompt).toContain('Full-move counter: 2');
    expect(prompt).toContain('Is your king currently in check: yes');
    expect(prompt).toContain('(2 positions, initial position first)');
    expect(prompt).toContain('["e4"]');
  });

  it('renders "none" when castling rights are gone', () => {
    const context = makeTurnContext({
      currentState: makeChessState({ fen: '4k3/8/8/8/8/8/8/4K3 w - - 0 1' }),
    });
    expect(buildSystemPrompt('white', context)).toContain('Castling rights: none');
  });
});

describe('buildTurnPrompt', () => {
  it('describes the turn without feedback', () => {
    const prompt = buildTurnPrompt('white', startContext());
    expect(prompt).toContain('It is your turn as white (ply 0).');
    expect(prompt).toContain('Call make_chess_move exactly once');
    expect(prompt).not.toContain('was rejected');
  });

  it('stamps the per-run signature so each run is a fresh game', () => {
    const prompt = buildTurnPrompt('white', startContext());
    expect(prompt).toContain('Run signature: test-run-signature.');
  });

  it('invites opening variety on the first move only', () => {
    const opening = buildTurnPrompt('white', startContext());
    expect(opening).toContain('first move of a fresh game');
    const later = buildTurnPrompt(
      'black',
      makeTurnContext({
        currentState: makeChessState({ ply: 3 }),
        moveHistory: ['e4', 'e5', 'Nf3'],
      }),
    );
    expect(later).not.toContain('first move of a fresh game');
    expect(later).toContain('Run signature: test-run-signature.');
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
