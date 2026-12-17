import { themePalette, withAlpha, type ThemePalette } from '@/design/tokens';
import type { BenchmarkOutcome, ChessState, MoveRecord } from '@/types';

/**
 * Replay-video engine: turns a finished game's stateHistory + moves into a
 * constant-tempo board film. Every move gets the same duration (default
 * 500ms) regardless of how long the model actually took, and the moving
 * piece glides smoothly from its origin square to its destination.
 * Rendering is canvas 2D so the same frames drive the on-screen preview
 * and the downloadable WebM export.
 */

export type BoardPiece = string; // 'K'..'P' white, 'k'..'p' black

/** Parse a FEN placement field into an 8x8 matrix, rank 8 first. */
export function parsePlacement(fen: string): (BoardPiece | null)[][] {
  const placement = fen.split(' ')[0] ?? '';
  const ranks = placement.split('/');
  const board: (BoardPiece | null)[][] = [];
  for (let r = 0; r < 8; r++) {
    const row: (BoardPiece | null)[] = [];
    const rankText = ranks[r] ?? '';
    for (const ch of rankText) {
      if (ch >= '1' && ch <= '8') {
        for (let i = 0; i < Number(ch); i++) row.push(null);
      } else {
        row.push(ch);
      }
    }
    while (row.length < 8) row.push(null);
    board.push(row.slice(0, 8));
  }
  return board;
}

export function squareToXY(square: string): { file: number; rank: number } {
  return {
    file: square.charCodeAt(0) - 97, // a=0
    rank: 8 - Number(square[1]), // rank 8 = row 0
  };
}

export function xyToSquare(file: number, rank: number): string {
  return `${String.fromCharCode(97 + file)}${8 - rank}`;
}

/** Ease-out cubic: fast start, soft arrival. t is clamped to [0, 1]. */
export function easeOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - clamped, 3);
}

export interface VideoFrame {
  /** Index into stateHistory (0 = initial position, k = after k plies). */
  ply: number;
  /** 0-based index of the move being shown (-1 before the first move). */
  moveIndex: number;
  /** 8x8 pieces for this frame (moving piece already relocated if t>=1). */
  board: (BoardPiece | null)[][];
  /** Moving piece mid-glide, or null when settled. */
  moving: { piece: BoardPiece; fromFile: number; fromRank: number; toFile: number; toRank: number; t: number } | null;
  highlightFrom: string | null;
  highlightTo: string | null;
  lastSan: string | null;
  justCaptured: boolean;
}

export interface ReplayVideoSource {
  stateHistory: Pick<ChessState, 'fen'>[];
  moves: MoveRecord[];
  outcome: BenchmarkOutcome | null;
  whiteLabel: string;
  blackLabel: string;
  whiteModel: string;
  blackModel: string;
  title: string;
}

const GLYPHS: Record<string, string> = {
  K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟',
  k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟',
};

function isWhitePiece(piece: BoardPiece): boolean {
  return piece === piece.toUpperCase();
}

/**
 * Frame at time `ms` into the film. Timeline per move: glide (first 55% of
 * the move slot) then a settle hold showing the resulting position. The
 * initial position holds for half a slot so the film does not jump in.
 */
export function frameAt(
  source: ReplayVideoSource,
  ms: number,
  moveMs: number,
): VideoFrame {
  const { stateHistory, moves } = source;
  const slot = Math.max(60, moveMs);
  const initialHold = slot * 0.5;

  if (!stateHistory.length) {
    return {
      ply: 0,
      moveIndex: -1,
      board: parsePlacement('8/8/8/8/8/8/8/8 w - - 0 1'),
      moving: null,
      highlightFrom: null,
      highlightTo: null,
      lastSan: null,
      justCaptured: false,
    };
  }

  if (ms < initialHold || moves.length === 0) {
    return {
      ply: 0,
      moveIndex: -1,
      board: parsePlacement(stateHistory[0].fen),
      moving: null,
      highlightFrom: null,
      highlightTo: null,
      lastSan: null,
      justCaptured: false,
    };
  }

  // MoveRecord.ply is 1-based (ply 1 = first move), stateHistory[0] is the
  // initial position, and stateHistory[k] is the position after k plies.
  const rawIndex = Math.floor((ms - initialHold) / slot);
  const index = Math.min(rawIndex, moves.length - 1);
  const within = rawIndex > index ? slot : (ms - initialHold) - index * slot;
  const move = moves[index];
  const moveIndex = moves.indexOf(move);
  const beforeFen = stateHistory[moveIndex]?.fen ?? move.fenBefore;
  const afterBoard = parsePlacement(stateHistory[moveIndex + 1]?.fen ?? move.fenAfter);
  const glideMs = slot * 0.55;

  if (within < glideMs) {
    const from = squareToXY(move.from);
    const to = squareToXY(move.to);
    const board = parsePlacement(beforeFen);
    const piece = (move.promotion
      ? move.color === 'white'
        ? move.promotion.toUpperCase()
        : move.promotion.toLowerCase()
      : board[from.rank][from.file]) ?? move.piece;
    board[from.rank][from.file] = null;
    board[to.rank][to.file] = null;
    return {
      ply: moveIndex,
      moveIndex,
      board,
      moving: {
        piece,
        fromFile: from.file,
        fromRank: from.rank,
        toFile: to.file,
        toRank: to.rank,
        t: easeOutCubic(within / glideMs),
      },
      highlightFrom: move.from,
      highlightTo: move.to,
      lastSan: null,
      justCaptured: false,
    };
  }

  return {
    ply: moveIndex + 1,
    moveIndex,
    board: afterBoard,
    moving: null,
    highlightFrom: move.from,
    highlightTo: move.to,
    lastSan: move.san,
    justCaptured: Boolean(move.captured),
  };
}

export function totalDurationMs(source: ReplayVideoSource, moveMs: number): number {
  const slot = Math.max(60, moveMs);
  const moves = source.moves.length;
  return slot * 0.5 + moves * slot + slot * 1.2; // intro + moves + ending hold
}

/** Film time at which move `index` (0-based) starts gliding. */
export function timeForMoveIndex(index: number, moveMs: number): number {
  const slot = Math.max(60, moveMs);
  return slot * 0.5 + Math.max(0, index) * slot;
}

/** Move index whose slot contains `ms` (-1 during the intro hold). */
export function moveIndexAtTime(source: ReplayVideoSource, ms: number, moveMs: number): number {
  const slot = Math.max(60, moveMs);
  const initialHold = slot * 0.5;
  if (ms < initialHold || source.moves.length === 0) return -1;
  const index = Math.floor((ms - initialHold) / slot);
  return Math.min(index, source.moves.length - 1);
}

/* ------------------------------------------------------------------ */
/* Canvas rendering                                                    */
/* ------------------------------------------------------------------ */

export interface RenderOptions {
  width: number;
  height: number;
  orientation: 'white' | 'black';
  timeMs: number;
  moveMs: number;
}

function squareCenter(file: number, rank: number, boardX: number, boardY: number, sq: number): { x: number; y: number } {
  return { x: boardX + file * sq + sq / 2, y: boardY + rank * sq + sq / 2 };
}

function drawPiece(
  ctx: CanvasRenderingContext2D,
  palette: ThemePalette,
  piece: BoardPiece,
  cx: number,
  cy: number,
  size: number,
) {
  const glyph = GLYPHS[piece] ?? piece;
  ctx.save();
  ctx.font = `${size}px "Segoe UI Symbol", "Noto Sans Symbols 2", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (isWhitePiece(piece)) {
    ctx.fillStyle = palette.filmPaper;
    ctx.strokeStyle = withAlpha(palette.filmInk, 0.85);
    ctx.lineWidth = Math.max(1, size / 18);
    ctx.strokeText(glyph, cx, cy + size * 0.04);
    ctx.fillText(glyph, cx, cy + size * 0.04);
  } else {
    ctx.fillStyle = palette.filmInk;
    ctx.strokeStyle = withAlpha(palette.filmPaper, 0.35);
    ctx.lineWidth = Math.max(0.6, size / 28);
    ctx.strokeText(glyph, cx, cy + size * 0.04);
    ctx.fillText(glyph, cx, cy + size * 0.04);
  }
  ctx.restore();
}

/** Draw one film frame (board, strips, move banner, progress) onto ctx. */
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  source: ReplayVideoSource,
  options: RenderOptions,
) {
  const { width, height, orientation, timeMs, moveMs } = options;
  const palette = themePalette();
  const frame = frameAt(source, timeMs, moveMs);
  const total = totalDurationMs(source, moveMs);
  const progress = total > 0 ? Math.min(1, timeMs / total) : 0;

  ctx.fillStyle = palette.filmBg;
  ctx.fillRect(0, 0, width, height);

  const pad = Math.round(width * 0.045);
  const boardSize = Math.min(width - pad * 2, height * 0.62);
  const boardX = Math.round((width - boardSize) / 2);
  const stripH = Math.round(boardSize * 0.085);
  const boardY = Math.round(height * 0.16);
  const sq = boardSize / 8;

  const fileOf = (displayFile: number) => (orientation === 'white' ? displayFile : 7 - displayFile);
  const rankOf = (displayRank: number) => (orientation === 'white' ? displayRank : 7 - displayRank);

  const drawStrip = (y: number, color: 'white' | 'black', active: boolean, label: string, model: string) => {
    ctx.fillStyle = withAlpha(palette.filmPaper, 0.06);
    ctx.fillRect(boardX, y, boardSize, stripH);
    ctx.strokeStyle = withAlpha(palette.filmPaper, 0.14);
    ctx.strokeRect(boardX + 0.5, y + 0.5, boardSize - 1, stripH - 1);
    const dotX = boardX + stripH * 0.55;
    const dotY = y + stripH / 2;
    ctx.beginPath();
    ctx.arc(dotX, dotY, stripH * 0.22, 0, Math.PI * 2);
    if (color === 'white') {
      ctx.fillStyle = palette.filmPaper;
      ctx.fill();
      ctx.strokeStyle = palette.filmInk;
      ctx.stroke();
    } else {
      ctx.fillStyle = palette.filmInk;
      ctx.fill();
      ctx.strokeStyle = palette.filmPaper;
      ctx.stroke();
    }
    ctx.fillStyle = palette.filmPaper;
    ctx.font = `600 ${Math.round(stripH * 0.42)}px Inter, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, dotX + stripH * 0.45, dotY - stripH * 0.12);
    ctx.fillStyle = withAlpha(palette.filmPaper, 0.55);
    ctx.font = `${Math.round(stripH * 0.32)}px "JetBrains Mono", monospace`;
    const meta = active ? 'to move' : model;
    ctx.fillText(meta, dotX + stripH * 0.45, dotY + stripH * 0.28);
    if (active) {
      ctx.fillStyle = palette.filmSuccess;
      ctx.beginPath();
      ctx.arc(boardX + boardSize - stripH * 0.5, dotY, stripH * 0.09, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  const topColor = orientation === 'white' ? 'black' : 'white';
  const bottomColor = orientation === 'white' ? 'white' : 'black';
  const currentMove = source.moves[frame.ply - 1];
  const turnColor = currentMove
    ? currentMove.color === 'white'
      ? 'black'
      : 'white'
    : frame.ply === 0
      ? 'white'
      : 'black';
  const settled = frame.moving === null && frame.ply > 0;

  // Squares
  for (let dr = 0; dr < 8; dr++) {
    for (let df = 0; df < 8; df++) {
      const f = fileOf(df);
      const r = rankOf(dr);
      ctx.fillStyle = (f + r) % 2 === 0 ? palette.boardLight : palette.boardDark;
      ctx.fillRect(boardX + df * sq, boardY + dr * sq, sq + 0.5, sq + 0.5);
    }
  }

  // Highlights
  const highlight = (square: string | null, alpha: number) => {
    if (!square) return;
    const { file, rank } = squareToXY(square);
    const df = orientation === 'white' ? file : 7 - file;
    const dr = orientation === 'white' ? rank : 7 - rank;
    ctx.fillStyle = withAlpha(palette.filmAccent, alpha);
    ctx.fillRect(boardX + df * sq, boardY + dr * sq, sq, sq);
  };
  if (settled) {
    highlight(frame.highlightFrom, 0.22);
    highlight(frame.highlightTo, 0.3);
  } else if (frame.moving) {
    highlight(frame.highlightFrom, 0.18);
  }

  // Static pieces (display coords)
  const pieceAtDisplay = (df: number, dr: number) => frame.board[rankOf(dr)][fileOf(df)];
  for (let dr = 0; dr < 8; dr++) {
    for (let df = 0; df < 8; df++) {
      const piece = pieceAtDisplay(df, dr);
      if (!piece) continue;
      const { x, y } = squareCenter(df, dr, boardX, boardY, sq);
      drawPiece(ctx, palette, piece, x, y, sq * 0.78);
    }
  }

  // Moving piece glide (eased position)
  if (frame.moving) {
    const m = frame.moving;
    const fx = orientation === 'white' ? m.fromFile : 7 - m.fromFile;
    const fy = orientation === 'white' ? m.fromRank : 7 - m.fromRank;
    const tx = orientation === 'white' ? m.toFile : 7 - m.toFile;
    const ty = orientation === 'white' ? m.toRank : 7 - m.toRank;
    const from = squareCenter(fx, fy, boardX, boardY, sq);
    const to = squareCenter(tx, ty, boardX, boardY, sq);
    const t = m.t;
    const x = from.x + (to.x - from.x) * t;
    const y = from.y + (to.y - from.y) * t - Math.sin(Math.min(1, t) * Math.PI) * sq * 0.12;
    // soft shadow under the gliding piece
    ctx.save();
    ctx.fillStyle = withAlpha(palette.filmInk, 0.25);
    ctx.beginPath();
    ctx.ellipse(x, y + sq * 0.3, sq * 0.3, sq * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    drawPiece(ctx, palette, m.piece, x, y, sq * 0.82);
  }

  // Coordinates
  ctx.font = `600 ${Math.max(9, Math.round(sq * 0.22))}px Inter, sans-serif`;
  ctx.textAlign = 'left';
  for (let i = 0; i < 8; i++) {
    const f = orientation === 'white' ? i : 7 - i;
    const r = orientation === 'white' ? i : 7 - i;
    ctx.fillStyle = (f + 7) % 2 === 0 ? palette.boardNotationDark : palette.boardNotationLight;
    ctx.fillText(String.fromCharCode(97 + f), boardX + i * sq + sq * 0.06, boardY + boardSize - sq * 0.12);
    ctx.fillStyle = (7 + r) % 2 === 0 ? palette.boardNotationDark : palette.boardNotationLight;
    ctx.fillText(String(8 - r), boardX + sq * 0.06, boardY + i * sq + sq * 0.24);
  }

  // Header text
  ctx.fillStyle = palette.filmPaper;
  ctx.textAlign = 'left';
  ctx.font = `600 ${Math.round(height * 0.032)}px Fraunces, Georgia, serif`;
  ctx.fillText(source.title, pad, Math.round(height * 0.075));
  ctx.fillStyle = withAlpha(palette.filmPaper, 0.55);
  ctx.font = `${Math.round(height * 0.02)}px "JetBrains Mono", monospace`;
  const moveNumber = frame.ply === 0 ? 0 : Math.ceil(frame.ply / 2);
  ctx.fillText(`PLY ${frame.ply} · MOVE ${moveNumber} · ${source.moves.length} MOVES`, pad, Math.round(height * 0.112));

  // Strips
  drawStrip(boardY - stripH - 6, topColor, settled ? turnColor === topColor : frame.moving ? (source.moves[frame.ply]?.color === topColor) : topColor === 'white', topColor === 'white' ? source.whiteLabel : source.blackLabel, topColor === 'white' ? source.whiteModel : source.blackModel);
  drawStrip(boardY + boardSize + 6, bottomColor, settled ? turnColor === bottomColor : frame.moving ? (source.moves[frame.ply]?.color === bottomColor) : bottomColor === 'white', bottomColor === 'white' ? source.whiteLabel : source.blackLabel, bottomColor === 'white' ? source.whiteModel : source.blackModel);

  // Move banner + outcome
  const bannerY = boardY + boardSize + stripH + 22;
  ctx.textAlign = 'center';
  const atEnd = timeMs >= total - Math.max(60, moveMs) * 1.2;
  if (atEnd && source.outcome) {
    ctx.fillStyle = palette.filmPaper;
    ctx.font = `600 ${Math.round(height * 0.036)}px Fraunces, Georgia, serif`;
    const winner = source.outcome.winner
      ? `${source.outcome.winner === 'white' ? source.whiteLabel : source.blackLabel} wins`
      : 'Draw';
    ctx.fillText(winner, width / 2, bannerY + Math.round(height * 0.03));
    ctx.fillStyle = withAlpha(palette.filmPaper, 0.6);
    ctx.font = `${Math.round(height * 0.02)}px "JetBrains Mono", monospace`;
    ctx.fillText(source.outcome.detail, width / 2, bannerY + Math.round(height * 0.03) + Math.round(height * 0.035));
  } else if (frame.lastSan || frame.moving) {
    const move = frame.moving ? source.moves[frame.ply] : source.moves[frame.ply - 1];
    if (move) {
      ctx.fillStyle = palette.filmPaper;
      ctx.font = `600 ${Math.round(height * 0.034)}px "JetBrains Mono", monospace`;
      const who = move.color === 'white' ? source.whiteLabel : source.blackLabel;
      ctx.fillText(`${who}: ${move.san}${move.isCheck ? (move.isCheckmate ? '#' : '+') : ''}`, width / 2, bannerY + Math.round(height * 0.028));
    }
  }

  // Progress bar
  const barY = height - Math.round(height * 0.045);
  ctx.fillStyle = withAlpha(palette.filmPaper, 0.18);
  ctx.fillRect(pad, barY, width - pad * 2, 3);
  ctx.fillStyle = palette.filmAccent;
  ctx.fillRect(pad, barY, (width - pad * 2) * progress, 3);
}

/* ------------------------------------------------------------------ */
/* WebM export (MediaRecorder over canvas.captureStream)               */
/* ------------------------------------------------------------------ */

export function pickVideoMimeType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return null;
}

export interface ExportProgress {
  done: boolean;
  error: string | null;
  blob: Blob | null;
  mimeType: string | null;
}

/**
 * Render the whole film offscreen at 30fps and record it. Runs in real time
 * (a 40-move game at 500ms/move takes ~21s to encode) because
 * captureStream + MediaRecorder are realtime APIs; progress is reported
 * via onProgress so the UI can show a bar and offer cancel.
 */
export async function exportReplayVideo(
  source: ReplayVideoSource,
  options: {
    moveMs: number;
    orientation: 'white' | 'black';
    width?: number;
    height?: number;
    signal: AbortSignal;
    onProgress?: (fraction: number) => void;
  },
): Promise<ExportProgress> {
  const mimeType = pickVideoMimeType();
  if (!mimeType) {
    return { done: false, error: 'Video recording is not supported in this browser.', blob: null, mimeType: null };
  }
  const width = options.width ?? 960;
  const height = options.height ?? 720;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { done: false, error: 'Canvas is not available in this browser.', blob: null, mimeType };
  }
  const canvasStream = canvas.captureStream(30);
  const recorder = new MediaRecorder(canvasStream, {
    mimeType,
    videoBitsPerSecond: 6_000_000,
  });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });

  const total = totalDurationMs(source, options.moveMs);
  const startedAt = performance.now();
  recorder.start(200);

  const tick = () => {
    const elapsed = performance.now() - startedAt;
    drawFrame(ctx, source, {
      width,
      height,
      orientation: options.orientation,
      timeMs: Math.min(elapsed, total),
      moveMs: options.moveMs,
    });
    options.onProgress?.(Math.min(1, elapsed / total));
  };

  try {
    await new Promise<void>((resolve, reject) => {
      const frameLoop = () => {
        if (options.signal.aborted) {
          reject(new Error('Recording cancelled.'));
          return;
        }
        tick();
        if (performance.now() - startedAt >= total) {
          resolve();
          return;
        }
        requestAnimationFrame(frameLoop);
      };
      frameLoop();
    });
  } catch (error) {
    if (recorder.state !== 'inactive') recorder.stop();
    await stopped;
    return {
      done: false,
      error: error instanceof Error ? error.message : 'Recording failed.',
      blob: null,
      mimeType,
    };
  }

  if (recorder.state !== 'inactive') recorder.stop();
  await stopped;
  const blob = new Blob(chunks, { type: mimeType });
  return { done: true, error: null, blob, mimeType };
}
