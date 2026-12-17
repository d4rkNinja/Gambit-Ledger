import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
  START_FEN,
  ChessSession,
  capturedPieces,
  colorFromTurn,
  humanReadableBoard,
  materialCounts,
  parseFen,
  validateFen,
  type MoveCommitResult,
} from '@/lib/chess';
import type { MoveToolInput } from '@/types';

function apply(session: ChessSession, from: string, to: string, promotion?: MoveToolInput['promotion']): MoveCommitResult {
  return session.validateAndApply({ from, to, ...(promotion ? { promotion } : {}) }, 'turn-test');
}

function accept(session: ChessSession, from: string, to: string, promotion?: MoveToolInput['promotion']) {
  const result = apply(session, from, to, promotion);
  if (!result.ok) throw new Error(`Expected ${from}-${to} to be accepted but it was rejected: ${result.reason}`);
  return result.move;
}

function reject(session: ChessSession, from: string, to: string, promotion?: MoveToolInput['promotion']): string {
  const result = apply(session, from, to, promotion);
  if (result.ok) throw new Error(`Expected ${from}-${to} to be rejected but it was accepted as ${result.move.san}`);
  return result.reason;
}

describe('ChessSession initial state', () => {
  it('starts with the initial position and exactly one history entry', () => {
    const session = new ChessSession();
    expect(session.fen).toBe(START_FEN);
    expect(session.turn).toBe('white');
    expect(session.ply).toBe(0);
    expect(session.stateHistory).toHaveLength(1);
    expect(session.stateHistory[0].fen).toBe(START_FEN);
    expect(session.moves).toHaveLength(0);
    expect(session.history).toEqual([]);
    expect(session.initialFen).toBe(START_FEN);
  });
});

describe('piece movement', () => {
  it('moves a pawn one square and hands the turn over', () => {
    const session = new ChessSession();
    const move = accept(session, 'e2', 'e3');
    expect(move.san).toBe('e3');
    expect(session.getPiece('e3')).toEqual({ type: 'p', color: 'white' });
    expect(session.getPiece('e2')).toBeNull();
    expect(session.turn).toBe('black');
  });

  it('moves a pawn two squares from its starting rank', () => {
    const session = new ChessSession();
    accept(session, 'e2', 'e4');
    expect(session.getPiece('e4')).toEqual({ type: 'p', color: 'white' });
    expect(session.ply).toBe(1);
  });

  it('refuses a blocked pawn push and a blocked double push', () => {
    const session = new ChessSession('4k3/8/8/8/8/4p3/4P3/4K3 w - - 0 1');
    expect(reject(session, 'e2', 'e3')).toContain('does not satisfy chess rules');
    expect(reject(session, 'e2', 'e4')).toContain('does not satisfy chess rules');
  });

  it('moves a knight and lets it jump over pieces', () => {
    const session = new ChessSession();
    accept(session, 'b1', 'c3');
    expect(session.getPiece('c3')).toEqual({ type: 'n', color: 'white' });
    expect(session.getPiece('b1')).toBeNull();
  });

  it('refuses a knight landing on an occupied friendly square', () => {
    const session = new ChessSession();
    expect(reject(session, 'b1', 'd2')).toContain('does not satisfy chess rules');
  });

  it('moves a bishop along a diagonal and refuses a blocked one', () => {
    const open = new ChessSession('4k3/8/8/8/8/8/8/4K1BR w - - 0 1');
    accept(open, 'g1', 'a7');
    expect(open.getPiece('a7')).toEqual({ type: 'b', color: 'white' });

    const blocked = new ChessSession();
    expect(reject(blocked, 'c1', 'd2')).toContain('does not satisfy chess rules');
  });

  it('moves a rook along a file and refuses a diagonal', () => {
    const session = new ChessSession('4k3/8/8/8/8/8/8/R3K3 w - - 0 1');
    accept(session, 'a1', 'a8');
    expect(session.getPiece('a8')).toEqual({ type: 'r', color: 'white' });
    const diagonal = new ChessSession('4k3/8/8/8/8/8/8/R3K3 w - - 0 1');
    expect(reject(diagonal, 'a1', 'b2')).toContain('does not satisfy chess rules');
  });

  it('moves a queen along ranks, files and diagonals', () => {
    const file = new ChessSession('4k3/8/8/8/8/8/8/3QK3 w - - 0 1');
    accept(file, 'd1', 'd8');
    expect(file.getPiece('d8')).toEqual({ type: 'q', color: 'white' });

    const diagonal = new ChessSession('4k3/8/8/8/8/8/8/3QK3 w - - 0 1');
    accept(diagonal, 'd1', 'h5');
    expect(diagonal.getPiece('h5')).toEqual({ type: 'q', color: 'white' });

    const blocked = new ChessSession();
    expect(reject(blocked, 'd1', 'd2')).toContain('does not satisfy chess rules');
  });

  it('moves a king one square and refuses two', () => {
    const session = new ChessSession('4k3/8/8/8/8/8/8/4K1R1 w - - 0 1');
    expect(reject(session, 'e1', 'e3')).toContain('does not satisfy chess rules');
    accept(session, 'e1', 'e2');
    expect(session.getPiece('e2')).toEqual({ type: 'k', color: 'white' });

    const blocked = new ChessSession();
    expect(reject(blocked, 'e1', 'e2')).toContain('does not satisfy chess rules');
  });

  it('captures an opposing piece and records it', () => {
    const session = new ChessSession();
    accept(session, 'e2', 'e4');
    accept(session, 'd7', 'd5');
    const move = accept(session, 'e4', 'd5');
    expect(move.captured).toBe('p');
    expect(session.getPiece('d5')).toEqual({ type: 'p', color: 'white' });
    expect(session.getPiece('e4')).toBeNull();
  });

  it('refuses a pawn capture onto an empty diagonal', () => {
    const session = new ChessSession();
    expect(reject(session, 'e2', 'f3')).toContain('does not satisfy chess rules');
  });
});

describe('move rejections', () => {
  it('rejects an illegal move', () => {
    const session = new ChessSession();
    expect(reject(session, 'e2', 'e5')).toContain('does not satisfy chess rules');
  });

  it('rejects an opponent piece on the agent turn', () => {
    const session = new ChessSession();
    expect(reject(session, 'e7', 'e5')).toBe('The source square does not contain the side-to-move piece.');
  });

  it('rejects an empty source square', () => {
    const session = new ChessSession();
    expect(reject(session, 'a3', 'a4')).toBe('The source square is empty.');
  });

  it('rejects moving into check', () => {
    const session = new ChessSession('3r3k/8/8/8/8/8/8/4K3 w - - 0 1');
    expect(reject(session, 'e1', 'd1')).toContain('does not satisfy chess rules');
    accept(session, 'e1', 'e2');
  });

  it('rejects a move that exposes the king', () => {
    const session = new ChessSession('4r2k/8/8/8/8/8/4R3/4K3 w - - 0 1');
    expect(reject(session, 'e2', 'd2')).toContain('does not satisfy chess rules');
    accept(session, 'e2', 'e3');
  });

  it('rejects malformed arguments', () => {
    const session = new ChessSession();
    expect(session.validateAndApply({ from: 'e2' } as never, 'turn-test')).toEqual({
      ok: false,
      reason: 'Malformed move arguments.',
    });
    expect(session.validateAndApply(null as never, 'turn-test')).toEqual({
      ok: false,
      reason: 'Malformed move arguments.',
    });
  });

  it('rejects non-standard square coordinates', () => {
    const session = new ChessSession();
    expect(reject(session, 'e9', 'e4')).toContain('standard coordinates');
    expect(reject(session, 'e2', 'z4')).toContain('standard coordinates');
  });

  it('rejects promotion errors', () => {
    const promotion = new ChessSession('8/P6k/8/8/8/8/8/K7 w - - 0 1');
    expect(reject(promotion, 'a7', 'a8')).toContain('promotion piece is required');
    expect(reject(promotion, 'a7', 'a8', 'k' as never)).toContain('Promotion must be one of');

    const session = new ChessSession();
    expect(reject(session, 'e2', 'e4', 'q')).toContain('Promotion is only allowed');
  });

  it('does not add state history entries for rejected moves', () => {
    const session = new ChessSession();
    accept(session, 'e2', 'e4');
    reject(session, 'e7', 'e4');
    expect(session.stateHistory).toHaveLength(2);
    expect(session.moves).toHaveLength(1);
    expect(session.history).toEqual(['e4']);
  });
});

describe('special rules', () => {
  it('allows kingside and queenside castling when legal', () => {
    const kingside = new ChessSession('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    const castle = accept(kingside, 'e1', 'g1');
    expect(castle.isCastle).toBe(true);
    expect(kingside.getPiece('g1')).toEqual({ type: 'k', color: 'white' });
    expect(kingside.getPiece('f1')).toEqual({ type: 'r', color: 'white' });

    const queenside = new ChessSession('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    accept(queenside, 'e1', 'c1');
    expect(queenside.getPiece('c1')).toEqual({ type: 'k', color: 'white' });
    expect(queenside.getPiece('d1')).toEqual({ type: 'r', color: 'white' });
  });

  it('refuses castling when blocked, through check, in check, or without rights', () => {
    const blocked = new ChessSession('r3k2r/8/8/8/8/8/8/R3KB1R w KQkq - 0 1');
    expect(reject(blocked, 'e1', 'g1')).toContain('does not satisfy chess rules');

    const throughCheck = new ChessSession('r3kr1r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    expect(reject(throughCheck, 'e1', 'g1')).toContain('does not satisfy chess rules');

    const inCheck = new ChessSession('4r2k/8/8/8/8/8/8/R3K2R w KQ - 0 1');
    expect(reject(inCheck, 'e1', 'g1')).toContain('does not satisfy chess rules');

    const noRights = new ChessSession('r3k2r/8/8/8/8/8/8/R3K2R w - - 0 1');
    expect(reject(noRights, 'e1', 'g1')).toContain('does not satisfy chess rules');
  });

  it('executes en passant immediately after the double push', () => {
    const session = new ChessSession();
    accept(session, 'e2', 'e4');
    accept(session, 'a7', 'a6');
    accept(session, 'e4', 'e5');
    accept(session, 'd7', 'd5');
    const move = accept(session, 'e5', 'd6');
    expect(move.isEnPassant).toBe(true);
    expect(session.getPiece('d5')).toBeNull();
    expect(session.getPiece('d6')).toEqual({ type: 'p', color: 'white' });
  });

  it('supports underpromotion', () => {
    const session = new ChessSession('8/P6k/8/8/8/8/8/K7 w - - 0 1');
    const move = accept(session, 'a7', 'a8', 'n');
    expect(move.isPromotion).toBe(true);
    expect(move.promotion).toBe('n');
    expect(session.getPiece('a8')).toEqual({ type: 'n', color: 'white' });
  });

  it('detects checkmate and refuses further moves', () => {
    const session = new ChessSession();
    accept(session, 'f2', 'f3');
    accept(session, 'e7', 'e5');
    accept(session, 'g2', 'g4');
    accept(session, 'd8', 'h4');
    const outcome = session.detectOutcome();
    expect(outcome?.reason).toBe('checkmate');
    expect(outcome?.result).toBe('black');
    expect(outcome?.winner).toBe('black');
    expect(reject(session, 'e2', 'e4')).toBe('The game is no longer active.');
  });

  it('detects stalemate', () => {
    const session = new ChessSession('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    expect(session.detectOutcome()?.reason).toBe('stalemate');
  });

  it('detects insufficient material', () => {
    const session = new ChessSession('8/8/8/4k3/8/8/8/4K3 w - - 0 1');
    expect(session.detectOutcome()?.reason).toBe('insufficient-material');
  });

  it('adjudicates threefold repetition', () => {
    const session = new ChessSession();
    for (const [from, to] of [
      ['g1', 'f3'],
      ['g8', 'f6'],
      ['f3', 'g1'],
      ['f6', 'g8'],
      ['g1', 'f3'],
      ['g8', 'f6'],
      ['f3', 'g1'],
      ['f6', 'g8'],
    ]) {
      accept(session, from, to);
    }
    const counts = session.repetitionCounts();
    expect(counts.get(START_FEN.split(' ').slice(0, 4).join(' '))).toBe(3);
    expect(session.detectOutcome()?.reason).toBe('threefold-repetition');
  });

  it('adjudicates the fifty-move rule', () => {
    const session = new ChessSession('7k/8/8/8/8/8/8/R6K w - - 99 60');
    accept(session, 'a1', 'a2');
    expect(session.detectOutcome()?.reason).toBe('fifty-move-rule');
  });

  it('detects the seventy-five-move rule on an already-exhausted clock', () => {
    const session = new ChessSession('7k/8/8/8/8/8/8/R6K w - - 150 100');
    expect(session.detectOutcome()?.reason).toBe('seventy-five-move-rule');
  });

  it('cannot reach fivefold repetition because threefold adjudicates first', () => {
    const session = new ChessSession();
    for (const [from, to] of [
      ['g1', 'f3'],
      ['g8', 'f6'],
      ['f3', 'g1'],
      ['f6', 'g8'],
      ['g1', 'f3'],
      ['g8', 'f6'],
      ['f3', 'g1'],
      ['f6', 'g8'],
    ]) {
      accept(session, from, to);
    }
    // A fifth occurrence would need four more plies, but the session refuses
    // moves once the threefold outcome is active.
    expect(reject(session, 'g1', 'f3')).toBe('The game is no longer active.');
  });
});

describe('history integrity', () => {
  it('records exactly one state per accepted move', () => {
    const session = new ChessSession();
    accept(session, 'e2', 'e4');
    accept(session, 'e7', 'e5');
    accept(session, 'g1', 'f3');
    expect(session.stateHistory).toHaveLength(4);
    expect(session.moves).toHaveLength(3);
    expect(session.stateHistory.map((state) => state.ply)).toEqual([0, 1, 2, 3]);
    expect(session.stateHistory.at(-1)?.turn).toBe('black');
    expect(session.history).toEqual(['e4', 'e5', 'Nf3']);
  });

  it('keeps the last move in the snapshot', () => {
    const session = new ChessSession();
    accept(session, 'e2', 'e4');
    expect(session.state.lastMove).toMatchObject({ from: 'e2', to: 'e4', san: 'e4', uci: 'e2e4' });
  });
});

describe('chess helpers', () => {
  it('parses FEN metadata', () => {
    expect(parseFen(START_FEN)).toEqual({
      castlingRights: 'KQkq',
      enPassantTarget: null,
      halfmoveClock: 0,
      fullmoveNumber: 1,
    });
    expect(parseFen('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1')).toEqual({
      castlingRights: 'KQkq',
      enPassantTarget: 'e3',
      halfmoveClock: 0,
      fullmoveNumber: 1,
    });
  });

  it('validates FEN strings', () => {
    expect(validateFen(START_FEN)).toEqual({ valid: true, message: 'Position is valid.' });
    expect(validateFen('not-a-fen').valid).toBe(false);
    const kingless = validateFen('8/8/8/8/8/8/8/8 w - - 0 1');
    expect(kingless.valid).toBe(false);
    expect(kingless.message.toLowerCase()).toContain('king');
    expect(validateFen('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3').valid).toBe(true);
  });

  it('renders a human readable board', () => {
    const session = new ChessSession();
    const lines = humanReadableBoard(session.state.board).split('\n');
    expect(lines[0]).toBe('8  r n b q k b n r');
    expect(lines[7]).toBe('1  R N B Q K B N R');
    expect(lines[8]).toBe('   a b c d e f g h');
  });

  it('counts material and captured pieces', () => {
    expect(materialCounts(new Chess())).toEqual({ white: 39, black: 39 });
    const game = new Chess();
    game.move('e4');
    game.move('d5');
    game.move('exd5');
    expect(materialCounts(game)).toEqual({ white: 39, black: 38 });

    const session = new ChessSession();
    accept(session, 'e2', 'e4');
    accept(session, 'd7', 'd5');
    accept(session, 'e4', 'd5');
    expect(capturedPieces(session.moves)).toEqual({ white: ['p'], black: [] });
  });

  it('maps the turn to the agent color', () => {
    expect(colorFromTurn('white')).toBe('white');
    expect(colorFromTurn('black')).toBe('black');
  });
});
