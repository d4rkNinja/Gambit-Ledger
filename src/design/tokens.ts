/**
 * JS mirror of the CSS design tokens for canvas/SVG consumers (Recharts,
 * react-chessboard, exports). Values must match src/index.css; the
 * scripts/check-system.mjs gate keeps raw hex out of components, so chart
 * and board colours flow through here. Keep in sync with :root/.dark.
 */

export interface ThemePalette {
  ink: string;
  muted: string;
  grid: string;
  tooltipBg: string;
  tooltipBorder: string;
  pie: string[];
  bar: string;
  boardLight: string;
  boardDark: string;
  boardNotationLight: string;
  boardNotationDark: string;
  boardHighlight: string;
}

const LIGHT: ThemePalette = {
  ink: '#1b1b19',
  muted: '#716e66',
  grid: '#d5d1c6',
  tooltipBg: '#faf9f5',
  tooltipBorder: '#d5d1c6',
  pie: ['#1b1b19', '#5f5b52', '#9c978a', '#c7c2b6', '#e2ded4'],
  bar: '#d0cbc0',
  boardLight: '#e8e4d9',
  boardDark: '#a8a294',
  boardNotationLight: '#f3f1eb',
  boardNotationDark: '#625f56',
  boardHighlight: 'rgba(232, 228, 217, 0.55)',
};

const DARK: ThemePalette = {
  ink: '#edebe3',
  muted: '#a8a598',
  grid: '#34342f',
  tooltipBg: '#242422',
  tooltipBorder: '#34342f',
  pie: ['#edebe3', '#a8a598', '#6f6d62', '#45453f', '#2a2a26'],
  bar: '#45453f',
  boardLight: '#e8e4d9',
  boardDark: '#a8a294',
  boardNotationLight: '#f3f1eb',
  boardNotationDark: '#625f56',
  boardHighlight: 'rgba(237, 235, 227, 0.5)',
};

export function isDarkTheme(): boolean {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
}

export function themePalette(): ThemePalette {
  return isDarkTheme() ? DARK : LIGHT;
}
