import { Chess, type Move, type PieceSymbol } from 'chess.js';
import type {
  AgentColor,
  BenchmarkOutcome,
  ChessState,
  LastMove,
  MoveRecord,
  MoveToolInput,
} from '@/types';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const SQUARE_PATTERN = /^[a-h][1-8]$/;

export interface FenMetadata {
  castlingRights: string;
  enPassantTarget: string | null;
  halfmoveClock: number;
  fullmoveNumber: number;
}

export function parseFen(fen: string): FenMetadata {
  const parts = fen.split(' ');
  return {
    castlingRights: parts[2] ?? '-',
    enPassantTarget: parts[3] && parts[3] !== '-' ? parts[3] : null,
    halfmoveClock: Number(parts[4] ?? 0),
    fullmoveNumber: Number(parts[5] ?? 1),
  };
}

export function boardToMatrix(game: Chess): (string | null)[][] {
  return game.board().map((rank) =>
    rank.map((piece) => (piece ? (piece.color === 'w' ? piece.type.toUpperCase() : piece.type) : null)),
  );
}

export function humanReadableBoard(board: (string | null)[][]): string {
  const rows = board.map((rank, index) => {
    const rankNumber = 8 - index;
    return `${rankNumber}  ${rank.map((piece) => piece ?? '.').join(' ')}`;
  });
  return [...rows, '   a b c d e f g h'].join('\n');
}

export function materialCounts(game: Chess): { white: number; black: number } {
  const board = game.board();
  let white = 0;
  let black = 0;
  for (const rank of board) {
    for (const piece of rank) {
      if (!piece) continue;
      const value = PIECE_VALUES[piece.type];
      if (piece.color === 'w') white += value;
      else black += value;
    }
  }
  return { white, black };
}

function repetitionKey(fen: string): string {
  const parts = fen.split(' ');
  let enPassant = parts[3] ?? '-';
  if (enPassant !== '-') {
    const game = new Chess(fen);
    const file = enPassant.charCodeAt(0) - 97;
    const rank = Number(enPassant[1]);
    const sideToMove = game.turn();
    const pawnRank = sideToMove === 'w' ? rank - 1 : rank + 1;
    const enemyColor = sideToMove === 'w' ? 'b' : 'w';
    const possible =
      pawnRank >= 1 &&
      pawnRank <= 8 &&
      [file - 1, file + 1].some((adjacentFile) => {
        if (adjacentFile < 0 || adjacentFile > 7) return false;
        const square = `${String.fromCharCode(97 + adjacentFile)}${pawnRank}`;
        const piece = game.get(square as never);
        return piece?.type === 'p' && piece.color === enemyColor;
      });
    if (!possible) enPassant = '-';
  }
  return [parts[0], parts[1], parts[2], enPassant].join(' ');
}

export function validateFen(fen: string): { valid: boolean; message: string } {
  try {
    const game = new Chess(fen);
    const kings = game.board().flat().filter((piece) => piece?.type === 'k');
    if (kings.length !== 2) {
      return { valid: false, message: 'A position must contain exactly one king per side.' };
    }
    if (game.turn() === 'w' && game.inCheck() && game.isCheckmate()) {
      return { valid: true, message: 'Position is valid, but White is already checkmated.' };
    }
    if (game.turn() === 'b' && game.inCheck() && game.isCheckmate()) {
      return { valid: true, message: 'Position is valid, but Black is already checkmated.' };
    }
    return { valid: true, message: 'Position is valid.' };
  } catch (error) {
    return {
      valid: false,
      message: error instanceof Error ? error.message : 'Invalid FEN position.',
    };
  }
}

export type MoveCommitResult =
  | { ok: true; move: MoveRecord }
  | { ok: false; reason: string };

export class ChessSession {
  private game: Chess;
  readonly initialFen: string;
  readonly stateHistory: ChessState[] = [];
  readonly moveHistory: string[] = [];
  readonly moves: MoveRecord[] = [];
  private lastMove: LastMove | null = null;

  constructor(fen: string = START_FEN) {
    this.game = new Chess(fen);
    this.initialFen = this.game.fen();
    this.stateHistory.push(this.snapshotState());
  }

  get fen(): string {
    return this.game.fen();
  }

  get turn(): AgentColor {
    return this.game.turn() === 'w' ? 'white' : 'black';
  }

  get ply(): number {
    return this.moves.length;
  }

  get history(): string[] {
    return [...this.moveHistory];
  }

  get state(): ChessState {
    return this.snapshotState();
  }

  get recentMove(): MoveRecord | null {
    return this.moves.at(-1) ?? null;
  }

  getPiece(square: string): { type: string; color: AgentColor } | null {
    if (!SQUARE_PATTERN.test(square)) return null;
    const piece = this.game.get(square as never);
    if (!piece) return null;
    return { type: piece.type, color: piece.color === 'w' ? 'white' : 'black' };
  }

  inCheck(): boolean {
    return this.game.inCheck();
  }

  snapshotState(): ChessState {
    return {
      ply: this.moves.length,
      fen: this.game.fen(),
      turn: this.turn,
      board: boardToMatrix(this.game),
      lastMove: this.lastMove,
      isCheck: this.game.inCheck(),
    };
  }

  private lastMoveFromMove(move: Move): LastMove {
    return {
      from: move.from,
      to: move.to,
      ...(move.promotion ? { promotion: move.promotion } : {}),
      san: move.san,
      uci: `${move.from}${move.to}${move.promotion ?? ''}`,
    };
  }

  validateAndApply(input: MoveToolInput, turnId: string): MoveCommitResult {
    if (!input || typeof input.from !== 'string' || typeof input.to !== 'string') {
      return { ok: false, reason: 'Malformed move arguments.' };
    }
    if (!SQUARE_PATTERN.test(input.from) || !SQUARE_PATTERN.test(input.to)) {
      return { ok: false, reason: 'Squares must use standard coordinates such as e2 and e4.' };
    }
    if (input.promotion && !['q', 'r', 'b', 'n'].includes(input.promotion)) {
      return { ok: false, reason: 'Promotion must be one of q, r, b or n.' };
    }
    if (this.detectOutcome()) {
      return { ok: false, reason: 'The game is no longer active.' };
    }

    const source = this.getPiece(input.from);
    if (!source) {
      return { ok: false, reason: 'The source square is empty.' };
    }
    if (source.color !== this.turn) {
      return { ok: false, reason: 'The source square does not contain the side-to-move piece.' };
    }

    const promotionRank = this.turn === 'white' ? '8' : '1';
    const requiresPromotion = source.type === 'p' && input.to.endsWith(promotionRank);
    if (requiresPromotion && !input.promotion) {
      return { ok: false, reason: 'A promotion piece is required when a pawn reaches the last rank.' };
    }
    if (!requiresPromotion && input.promotion) {
      return { ok: false, reason: 'Promotion is only allowed when a pawn reaches the last rank.' };
    }

    const beforeFen = this.game.fen();
    const meta = parseFen(beforeFen);
    let trialMove: Move | null = null;
    try {
      const trial = new Chess(beforeFen);
      trialMove = trial.move({
        from: input.from,
        to: input.to,
        ...(input.promotion ? { promotion: input.promotion } : {}),
      });
    } catch {
      trialMove = null;
    }
    if (!trialMove) {
      return { ok: false, reason: 'The move does not satisfy chess rules in this position.' };
    }

    let committed: Move;
    try {
      committed = this.game.move({
        from: input.from,
        to: input.to,
        ...(input.promotion ? { promotion: input.promotion } : {}),
      });
    } catch {
      return { ok: false, reason: 'The move could not be committed.' };
    }

    this.lastMove = this.lastMoveFromMove(committed);
    const material = materialCounts(this.game);
    const record: MoveRecord = {
      id: `${turnId}-move`,
      ply: this.ply + 1,
      moveNumber: meta.fullmoveNumber,
      color: this.turn === 'white' ? 'black' : 'white',
      from: committed.from,
      to: committed.to,
      ...(committed.promotion ? { promotion: committed.promotion } : {}),
      san: committed.san,
      uci: `${committed.from}${committed.to}${committed.promotion ?? ''}`,
      piece: committed.piece,
      ...(committed.captured ? { captured: committed.captured } : {}),
      fenBefore: beforeFen,
      fenAfter: this.game.fen(),
      isCheck: this.game.inCheck(),
      isCheckmate: this.game.isCheckmate(),
      isCastle: committed.isKingsideCastle() || committed.isQueensideCastle(),
      isEnPassant: committed.isEnPassant(),
      isPromotion: committed.isPromotion(),
      materialWhite: material.white,
      materialBlack: material.black,
      timestamp: Date.now(),
      turnId,
    };
    this.moves.push(record);
    this.moveHistory.push(committed.san);
    this.stateHistory.push(this.snapshotState());
    return { ok: true, move: record };
  }

  repetitionCounts(): Map<string, number> {
    const counts = new Map<string, number>();
    for (const state of this.stateHistory) {
      const key = repetitionKey(state.fen);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }

  detectOutcome(): BenchmarkOutcome | null {
    const turn = this.turn;
    if (this.game.isCheckmate()) {
      const winner: AgentColor = turn === 'white' ? 'black' : 'white';
      return {
        kind: 'chess',
        result: winner,
        winner,
        reason: 'checkmate',
        detail: `${winner === 'white' ? 'White' : 'Black'} delivered checkmate.`,
      };
    }
    if (this.game.isStalemate()) {
      return {
        kind: 'chess',
        result: 'draw',
        winner: null,
        reason: 'stalemate',
        detail: 'The side to move has no legal moves and is not in check.',
      };
    }
    if (this.game.isInsufficientMaterial()) {
      return {
        kind: 'chess',
        result: 'draw',
        winner: null,
        reason: 'insufficient-material',
        detail: 'Neither side has enough material to force checkmate.',
      };
    }

    const counts = this.repetitionCounts();
    const currentKey = repetitionKey(this.game.fen());
    const repetitions = counts.get(currentKey) ?? 1;
    const meta = parseFen(this.game.fen());
    if (repetitions >= 5) {
      return {
        kind: 'chess',
        result: 'draw',
        winner: null,
        reason: 'fivefold-repetition',
        detail: 'The same position occurred five times. Automatic draw.',
      };
    }
    if (meta.halfmoveClock >= 150) {
      return {
        kind: 'chess',
        result: 'draw',
        winner: null,
        reason: 'seventy-five-move-rule',
        detail: 'Seventy-five moves elapsed without a pawn move or capture. Automatic draw.',
      };
    }
    if (repetitions >= 3) {
      return {
        kind: 'chess',
        result: 'draw',
        winner: null,
        reason: 'threefold-repetition',
        detail:
          'The same position occurred three times. Adjudicated as a draw under this benchmark\'s consistency convention.',
      };
    }
    if (meta.halfmoveClock >= 100) {
      return {
        kind: 'chess',
        result: 'draw',
        winner: null,
        reason: 'fifty-move-rule',
        detail:
          'Fifty moves elapsed without a pawn move or capture. Adjudicated as a draw under this benchmark\'s consistency convention.',
      };
    }
    return null;
  }

  pgn(headers: Record<string, string>): string {
    const replay = new Chess(this.initialFen);
    for (const san of this.moveHistory) replay.move(san);
    for (const [key, value] of Object.entries(headers)) replay.setHeader(key, value);
    return replay.pgn({ maxWidth: 80, newline: '\n' });
  }
}

export function colorFromTurn(turn: AgentColor): AgentColor {
  return turn;
}

export function capturedPieces(moves: MoveRecord[]): Record<AgentColor, string[]> {
  const captured: Record<AgentColor, string[]> = { white: [], black: [] };
  for (const move of moves) {
    if (!move.captured) continue;
    const piece = move.color === 'white' ? move.captured : move.captured.toUpperCase();
    captured[move.color].push(piece);
  }
  return captured;
}
