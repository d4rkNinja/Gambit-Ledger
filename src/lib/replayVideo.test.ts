import { describe, expect, it } from 'vitest';
import {
  easeOutCubic,
  frameAt,
  moveIndexAtTime,
  parsePlacement,
  squareToXY,
  timeForMoveIndex,
  totalDurationMs,
  type ReplayVideoSource,
} from './replayVideo';
import { ChessSession } from './chess';
import type { MoveRecord } from '@/types';

/** Build a real 4-ply game (e4 e5 Nf3 Nc6) through the app's own engine types. */
function buildSource(): ReplayVideoSource {
  const session = new ChessSession();
  const moves: MoveRecord[] = [];
  const uciMoves = [
    { from: 'e2', to: 'e4' },
    { from: 'e7', to: 'e5' },
    { from: 'g1', to: 'f3' },
    { from: 'b8', to: 'c6' },
  ];
  uciMoves.forEach((uci, index) => {
    const result = session.validateAndApply(uci, `test-turn-${index}`);
    expect(result.ok, `move ${index + 1} (${uci.from}${uci.to})`).toBe(true);
    if (result.ok) moves.push(result.move);
  });
  expect(moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
  const stateHistory = session.stateHistory;
  return {
    stateHistory,
    moves,
    outcome: null,
    whiteLabel: 'White agent',
    blackLabel: 'Black agent',
    whiteModel: 'gpt-test',
    blackModel: 'gpt-test',
    title: 'Gambit Ledger replay',
  };
}

describe('parsePlacement', () => {
  it('parses the starting position', () => {
    const board = parsePlacement(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    );
    expect(board[0].join('')).toBe('rnbqkbnr');
    expect(board[1].join('')).toBe('pppppppp');
    expect(board[6].join('')).toBe('PPPPPPPP');
    expect(board[7].join('')).toBe('RNBQKBNR');
  });

  it('parses sparse positions with digit compression', () => {
    const board = parsePlacement('8/8/4k3/8/8/3QK3/8/8 w - - 0 1');
    expect(board.flat().filter(Boolean)).toEqual(['k', 'Q', 'K']);
  });
});

describe('squareToXY', () => {
  it('maps a8 to the top-left and h1 to the bottom-right', () => {
    expect(squareToXY('a8')).toEqual({ file: 0, rank: 0 });
    expect(squareToXY('h1')).toEqual({ file: 7, rank: 7 });
    expect(squareToXY('e4')).toEqual({ file: 4, rank: 4 });
  });
});

describe('easeOutCubic', () => {
  it('clamps and eases', () => {
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(2)).toBe(1);
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 5);
  });
});

describe('frameAt', () => {
  const source = buildSource();
  const moveMs = 500;

  it('holds the initial position during the intro', () => {
    const frame = frameAt(source, 100, moveMs);
    expect(frame.ply).toBe(0);
    expect(frame.moving).toBeNull();
    expect(frame.board[7][4]).toBe('K');
  });

  it('glides the piece during the move slot', () => {
    // intro 250ms + 100ms into the first move's glide
    const frame = frameAt(source, 350, moveMs);
    expect(frame.moving).not.toBeNull();
    expect(frame.moving?.piece).toBe('P');
    expect(frame.moving?.fromFile).toBe(4);
    expect(frame.moving?.fromRank).toBe(6);
    expect(frame.moving?.toFile).toBe(4);
    expect(frame.moving?.toRank).toBe(4);
    expect(frame.moving?.t).toBeGreaterThan(0);
    expect(frame.moving?.t).toBeLessThan(1);
    // origin square is vacated while gliding
    expect(frame.board[6][4]).toBeNull();
  });

  it('settles with the piece on its destination after the glide', () => {
    // intro 250 + glide 275 = settle at 600ms
    const frame = frameAt(source, 600, moveMs);
    expect(frame.moving).toBeNull();
    expect(frame.ply).toBe(1);
    expect(frame.lastSan).toBe('e4');
    expect(frame.board[4][4]).toBe('P');
    expect(frame.board[6][4]).toBeNull();
  });

  it('advances evenly regardless of move index (constant tempo)', () => {
    const duration = totalDurationMs(source, moveMs);
    // 4 moves: 250 intro + 4*500 + 600 ending hold
    expect(duration).toBe(2850);
    const last = frameAt(source, duration - 1, moveMs);
    expect(last.ply).toBe(4);
  });

  it('exposes the current move index for the highlight rail', () => {
    expect(frameAt(source, 100, moveMs).moveIndex).toBe(-1);
    expect(frameAt(source, 350, moveMs).moveIndex).toBe(0);
    expect(frameAt(source, 600, moveMs).moveIndex).toBe(0);
    expect(frameAt(source, 900, moveMs).moveIndex).toBe(1);
  });
});

describe('move timing helpers', () => {
  const source = buildSource();

  it('maps film time to move index and back', () => {
    expect(moveIndexAtTime(source, 100, 500)).toBe(-1);
    expect(moveIndexAtTime(source, 260, 500)).toBe(0);
    expect(moveIndexAtTime(source, 760, 500)).toBe(1);
    expect(moveIndexAtTime(source, 99999, 500)).toBe(3);
    expect(timeForMoveIndex(0, 500)).toBe(250);
    expect(timeForMoveIndex(2, 500)).toBe(1250);
  });
});
