import { describe, expect, it } from 'vitest';
import {
  clamp,
  formatDuration,
  formatNumber,
  formatPercent,
  formatUsd,
  median,
  percentile,
  redactSecrets,
  shortId,
} from '@/lib/utils';

describe('formatting helpers', () => {
  it('formats durations with units', () => {
    expect(formatDuration(null)).toBe('Unavailable');
    expect(formatDuration(Number.NaN)).toBe('Unavailable');
    expect(formatDuration(250)).toBe('250 ms');
    expect(formatDuration(1500)).toBe('1.5 s');
    expect(formatDuration(65_000)).toBe('1m 5s');
  });

  it('formats numbers, percents and dollars without inventing values', () => {
    expect(formatNumber(null)).toBe('Unavailable');
    expect(formatNumber(1234.567, 2)).toBe((1234.567).toLocaleString(undefined, { maximumFractionDigits: 2, minimumFractionDigits: 2 }));
    expect(formatPercent(null)).toBe('Unavailable');
    expect(formatPercent(0.4567)).toBe('45.7%');
    expect(formatUsd(null)).toBe('Unavailable');
    expect(formatUsd(0)).toBe('$0.00');
    expect(formatUsd(0.004)).toBe('$0.00400');
    expect(formatUsd(12.345)).toBe('$12.35');
  });
});

describe('statistics helpers', () => {
  it('computes medians for odd and even samples', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([5])).toBe(5);
  });

  it('computes nearest-rank percentiles', () => {
    expect(percentile([], 95)).toBeNull();
    expect(percentile([10, 20, 30, 40], 95)).toBe(40);
    expect(percentile([10, 20, 30, 40], 50)).toBe(20);
    expect(percentile([10, 20, 30, 40], 0)).toBe(10);
    expect(percentile([10, 20, 30, 40], 100)).toBe(40);
  });

  it('clamps and shortens identifiers', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(clamp(2, 0, 3)).toBe(2);
    expect(shortId('abcdef123456')).toBe('abcdef12');
  });
});

describe('redactSecrets', () => {
  it('redacts common credential shapes', () => {
    expect(redactSecrets('key sk-abcdefgh12345678 here')).toBe('key [REDACTED_KEY] here');
    expect(redactSecrets('Authorization: Bearer abc.def.ghi')).toBe('Authorization: Bearer [REDACTED]');
    expect(redactSecrets('api_key=super-secret-value')).toBe('api_key=[REDACTED]');
    expect(redactSecrets('https://example.test/?token=abc123&x=1')).toBe('https://example.test/?token=[REDACTED]&x=1');
  });

  it('redacts explicitly supplied secrets and ignores short ones', () => {
    expect(redactSecrets('value is hunter2 and ab', ['hunter2', 'ab'])).toBe('value is [REDACTED] and ab');
  });

  it('leaves ordinary text alone', () => {
    expect(redactSecrets('e4 e5 Nf3')).toBe('e4 e5 Nf3');
  });
});
