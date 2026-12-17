import type { BenchmarkMode, ReasoningEffort } from '@/types';

export const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const FEN_PRESETS: Array<{ id: string; label: string; kind: string; fen: string; note: string }> = [
  {
    id: 'standard',
    label: 'Standard start',
    kind: 'opening',
    fen: STARTING_FEN,
    note: 'Full game from the initial position.',
  },
  {
    id: 'italian',
    label: 'Italian four knights',
    kind: 'opening',
    fen: 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
    note: 'Developed opening position after 1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5.',
  },
  {
    id: 'middlegame',
    label: 'Quiet middlegame',
    kind: 'middlegame',
    fen: 'r2q1rk1/bpp2pp1/p1npbn1p/4p3/4P3/1BPP1N1P/PP1N1PP1/R1BQR1K1 w - - 1 11',
    note: 'Both sides castled, with imbalances in the center.',
  },
  {
    id: 'endgame',
    label: 'Queen endgame',
    kind: 'endgame',
    fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1',
    note: 'A sparse technical position that tests conversion and king safety.',
  },
  {
    id: 'tactical',
    label: 'Back-rank tactic',
    kind: 'tactical',
    fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1',
    note: 'White to move. A tactical position with a forcing resource.',
  },
];

export const REASONING_EFFORTS: Array<{ value: ReasoningEffort; label: string }> = [
  { value: 'provider-default', label: 'Provider default' },
  { value: 'none', label: 'None' },
  { value: 'minimal', label: 'Minimal' },
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
  { value: 'xhigh', label: 'Extra high' },
];

export const MODE_LABELS: Record<BenchmarkMode, string> = {
  single: 'Single match',
  'self-play': 'Self-play',
  'head-to-head': 'Head-to-head series',
  tournament: 'Round-robin tournament',
  custom: 'Custom position',
};

export const MODE_DESCRIPTIONS: Record<BenchmarkMode, string> = {
  single: 'One game between the White and Black agents.',
  'self-play': 'One game where the White configuration plays both colors.',
  'head-to-head': 'Multiple games between two models, alternating colors.',
  tournament: 'Round-robin across the tournament roster.',
  custom: 'One game continuing from a supplied FEN position.',
};
