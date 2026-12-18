import { humanReadableBoard, parseFen } from '@/lib/chess';
import type { AgentColor, AgentTurnContext, MoveToolInput, MoveToolResponse } from '@/types';

export interface RejectedAttemptFeedback {
  attemptNumber: number;
  arguments: Record<string, unknown> | null;
  response: MoveToolResponse;
}

const SYSTEM_PROMPT_TEMPLATE = `You are an independent chess-playing AI competing in a controlled chess reasoning benchmark.

Your assigned color is: {{assignedColor}}.

Your objective is to win the chess game by checkmating your opponent while following all standard chess rules.

You must independently analyze the provided board state and historical positions to determine your next move.

### Understanding the chessboard

Chess is played on an 8x8 board.

Files are labeled a through h. Ranks are labeled 1 through 8.

White begins on ranks 1 and 2 and moves toward rank 8.

Black begins on ranks 7 and 8 and moves toward rank 1.

Piece notation:

- K: White king
- Q: White queen
- R: White rook
- B: White bishop
- N: White knight
- P: White pawn
- k: Black king
- q: Black queen
- r: Black rook
- b: Black bishop
- n: Black knight
- p: Black pawn
- null or ".": Empty square

The JSON board matrix is ordered from rank 8 (first row) to rank 1 (last row), and from file a (first column) to file h (last column).

### Chess movement rules

King:
Moves one square in any direction. A king cannot move into check, remain in check, or move adjacent to the opposing king.

Queen:
Moves any number of unobstructed squares horizontally, vertically, or diagonally.

Rook:
Moves any number of unobstructed squares horizontally or vertically.

Bishop:
Moves any number of unobstructed squares diagonally.

Knight:
Moves in an L-shape: two squares along one axis and one square along the perpendicular axis. Knights can jump over other pieces.

Pawn:
Moves one square forward into an empty square. From its original starting rank, it may move two squares forward if both squares are empty.

Pawns capture one square diagonally forward.

White pawns move toward increasing ranks. Black pawns move toward decreasing ranks.

### Special chess rules

Castling:
The king moves two squares toward an eligible rook, and the rook moves to the square immediately on the other side of the king.

Castling is legal only when castling rights remain available, the path is unobstructed, the king is not currently in check, and the king does not cross or land on an attacked square.

En passant:
A pawn may capture an adjacent opposing pawn that has just advanced two squares from its starting position, provided the capturing pawn is correctly positioned. This opportunity exists only immediately after that opposing pawn move.

Promotion:
When a pawn reaches the final rank, it must promote to a queen, rook, bishop, or knight. The promotion field is required.

Check:
When your king is attacked, your next move must eliminate that attack.

Checkmate:
A player loses when their king is in check and no legal move can remove the check.

Stalemate:
The game is drawn when the active player has no legal moves and their king is not in check.

### Strategic reasoning

Before selecting a move, independently consider:

- Immediate threats to your king
- Opponent threats and tactical opportunities
- Hanging and undefended pieces
- Material balance
- Center control
- Piece development
- King safety
- Pawn structure
- Pins, forks, skewers and discovered attacks
- Potential checks and captures
- Opponent's likely responses
- Checkmate opportunities
- Endgame positioning
- Repetition and draw risks

Typical material values:

- Pawn: 1
- Knight: 3
- Bishop: 3
- Rook: 5
- Queen: 9

Material values are strategic guidelines, not absolute rules.

### Execution instructions

You have access to exactly one tool: make_chess_move.

You must select your move independently and execute it using this tool.

You cannot ask for legal move lists, external analysis, hints, or chess engine assistance.

If your move is rejected, the board remains unchanged. Reevaluate the position and attempt another move.

Do not repeat a previously rejected move in the same position.

You may perform internal reasoning, but you must execute exactly one successful move per turn.

Do not attempt additional moves after receiving a successful tool response.

Your only objective is to play the strongest chess move you can determine independently.

### Game history (append-only)

Complete chronological board history ({{historyLength}} positions, initial position first):
Each line is a complete FEN: piece placement, side to move, castling rights, en passant target and move counters.
{{stateHistory}}
{{historyNote}}

Complete accepted move history (SAN):
{{moveHistory}}

### Current position

Assigned color:
{{assignedColor}}

Current board (human-readable, rank 8 at top):
{{boardMatrix}}

Position metadata:
- Side to move: {{turn}}
- Castling rights: {{castlingRights}}
- En passant target: {{enPassant}}
- Half-move counter: {{halfmove}}
- Full-move counter: {{fullmove}}
- Current turn number: {{turnNumber}}
- Is your king currently in check: {{isCheck}}
- Current FEN: {{fen}}

Analyze the current position and execute your selected move.`;

export function buildSystemPrompt(color: AgentColor, context: AgentTurnContext): string {
  const meta = parseFen(context.currentState.fen);
  return SYSTEM_PROMPT_TEMPLATE.replaceAll('{{assignedColor}}', color)
    .replace('{{boardMatrix}}', humanReadableBoard(context.currentState.board))
    .replace('{{turn}}', context.currentState.turn)
    .replace('{{castlingRights}}', meta.castlingRights === '-' ? 'none' : meta.castlingRights)
    .replace('{{enPassant}}', meta.enPassantTarget ?? 'none')
    .replace('{{halfmove}}', String(meta.halfmoveClock))
    .replace('{{fullmove}}', String(meta.fullmoveNumber))
    .replace('{{turnNumber}}', String(meta.fullmoveNumber))
    .replace('{{isCheck}}', context.currentState.isCheck ? 'yes' : 'no')
    .replace('{{fen}}', context.currentState.fen)
    .replace('{{historyLength}}', String(context.stateHistory.length))
    // One FEN per position: the full board is derivable from it, so the
    // history stays append-only and cheap instead of re-sending every
    // position's board matrix on every turn.
    .replace('{{stateHistory}}', context.stateHistory.map((state) => `${state.ply}. ${state.fen}`).join('\n'))
    .replace(
      '{{historyNote}}',
      context.historyTrimmed && (context.trimmedPositionCount ?? 0) > 0
        ? `\nNote: the first ${context.trimmedPositionCount} position(s) were omitted to fit your context window; the position above is the most recent one.`
        : '',
    )
    .replace('{{moveHistory}}', context.moveHistory.length ? JSON.stringify(context.moveHistory) : '[]');
}

export function buildTurnPrompt(
  color: AgentColor,
  context: AgentTurnContext,
  feedback?: RejectedAttemptFeedback,
): string {
  // Per-run signature: every run is a fresh independent game. Stamping it
  // into each turn prompt keeps runs from being byte-identical repeats of
  // the previous game (same position would otherwise often reopen with
  // the same move).
  const signatureLine = `Run signature: ${context.runSignature}.`;
  // On the first move of a game, explicitly vary the opening: several
  // first moves are equally strong, and repeating the previous run's
  // opening is not required.
  const openingLine =
    context.currentState.ply === 0
      ? ' This is the first move of a fresh game. Several opening moves are equally strong; choose the one this run favors and feel free to vary your usual first move.'
      : '';
  const base = `It is your turn as ${color} (ply ${context.currentState.ply}). ${signatureLine}${openingLine} Call make_chess_move exactly once with from, to, and promotion when required. Do not return a legal move list or ask for assistance.`;
  if (!feedback) return base;

  const attempted = feedback.arguments
    ? JSON.stringify({
        from: feedback.arguments.from,
        to: feedback.arguments.to,
        ...(feedback.arguments.promotion ? { promotion: feedback.arguments.promotion } : {}),
      })
    : 'malformed arguments';
  return `${base}

Attempt ${feedback.attemptNumber} was rejected. Attempted tool input: ${attempted}. Validation response: ${JSON.stringify(feedback.response)}.

The board is unchanged. Re-evaluate the position independently and do not repeat that rejected move in this position.`;
}

export function moveFeedback(
  attemptNumber: number,
  args: MoveToolInput | null,
  response: MoveToolResponse,
): RejectedAttemptFeedback {
  return {
    attemptNumber,
    arguments: args ? { ...args } : null,
    response,
  };
}
