import { cn } from '@/lib/utils';

const GLYPHS: Record<string, string> = {
  K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙',
  k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟',
};

export function PieceGlyph({ piece, className }: { piece: string; className?: string }) {
  const isWhite = piece === piece.toUpperCase();
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex size-4 items-center justify-center text-title leading-none',
        // White pieces read as paper with an ink outline effect; black pieces are solid ink.
        isWhite ? 'text-background [text-shadow:0_0_1px_var(--foreground)]' : 'text-foreground',
        className,
      )}
    >
      {GLYPHS[piece] ?? piece}
    </span>
  );
}
