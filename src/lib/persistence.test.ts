import { describe, expect, it } from 'vitest';
import {
  countBenchmarks,
  deleteBenchmark,
  getBenchmark,
  listBenchmarks,
  parseBenchmarkImport,
  sanitizeBenchmarkRecord,
  saveBenchmark,
} from '@/lib/persistence';
import type { BenchmarkRecord } from '@/types';
import { makeBenchmarkRecord, makeTurn } from '@/test/fixtures';

function withSecret(record: BenchmarkRecord): BenchmarkRecord {
  (record.agents.white as unknown as Record<string, unknown>).apiKey = 'sk-test-api-key-12345678';
  record.turns = [
    makeTurn({ error: 'request failed with sk-abcdefgh12345678 and Bearer abc.def.ghi' }),
  ];
  record.outcome = { ...record.outcome, detail: 'Leaked sk-zyxwvuts98765432 in the detail.' };
  return record;
}

function exportEnvelope(record: BenchmarkRecord): string {
  return JSON.stringify({
    format: 'gambit-ledger-benchmark',
    version: 1,
    exportedAt: 1_700_000_000_000,
    benchmark: record,
  });
}

describe('parseBenchmarkImport', () => {
  it('accepts an export envelope and strips secrets', () => {
    const record = withSecret(makeBenchmarkRecord());
    const parsed = parseBenchmarkImport(exportEnvelope(record));
    expect(parsed.id).toBe(record.id);
    expect(parsed.agents.white).not.toHaveProperty('apiKey');
    const serialized = JSON.stringify(parsed);
    expect(serialized).not.toContain('sk-test-api-key');
    expect(serialized).not.toContain('sk-abcdefgh12345678');
    expect(serialized).not.toContain('sk-zyxwvuts98765432');
    expect(serialized).not.toContain('abc.def.ghi');
    expect(serialized).toContain('[REDACTED');
  });

  it('accepts a bare benchmark record', () => {
    const record = makeBenchmarkRecord();
    expect(parseBenchmarkImport(JSON.stringify(record)).id).toBe(record.id);
  });

  it('rejects invalid files with specific messages', () => {
    const record = makeBenchmarkRecord();
    const without = (key: keyof BenchmarkRecord) => {
      const copy: Record<string, unknown> = { ...record };
      delete copy[key];
      return JSON.stringify(copy);
    };
    expect(() => parseBenchmarkImport('{not json')).toThrow('The selected file is not valid JSON.');
    expect(() => parseBenchmarkImport('[]')).toThrow('The benchmark file must contain a JSON object.');
    expect(() => parseBenchmarkImport('"text"')).toThrow('The benchmark file must contain a JSON object.');
    expect(() => parseBenchmarkImport(JSON.stringify({ format: 'gambit-ledger-benchmark', benchmark: null }))).toThrow(
      'Benchmark ID is missing.',
    );
    expect(() => parseBenchmarkImport(without('id'))).toThrow('Benchmark ID is missing.');
    expect(() => parseBenchmarkImport(without('timestamp'))).toThrow('Benchmark timestamp is missing.');
    expect(() => parseBenchmarkImport(without('protocolVersion'))).toThrow('Protocol version is missing.');
    expect(() => parseBenchmarkImport(without('agents'))).toThrow('Agent snapshots are missing.');
    expect(() => parseBenchmarkImport(without('moves'))).toThrow('Move history is missing.');
    expect(() => parseBenchmarkImport(JSON.stringify({ ...record, stateHistory: [] }))).toThrow(
      'Board state history is missing.',
    );
    expect(() => parseBenchmarkImport(JSON.stringify({ ...record, stateHistory: [{ ply: 0 }] }))).toThrow(
      'Board state history is malformed.',
    );
    expect(() => parseBenchmarkImport(without('turns'))).toThrow('Turn telemetry is missing.');
    expect(() => parseBenchmarkImport(without('outcome'))).toThrow('Benchmark outcome is missing.');
    expect(() => parseBenchmarkImport(without('metrics'))).toThrow('Benchmark metrics are missing.');
  });
});

describe('sanitizeBenchmarkRecord', () => {
  it('redacts secret values and removes secret keys recursively', () => {
    const record = makeBenchmarkRecord() as BenchmarkRecord & Record<string, unknown>;
    (record.agents.black as unknown as Record<string, unknown>).authorization = 'Bearer top.secret.token';
    record.nested = [{ api_key: 'plain-secret', note: 'uses sk-abcdefgh12345678' }];
    const sanitized = sanitizeBenchmarkRecord(record) as BenchmarkRecord & Record<string, unknown>;
    expect((sanitized.agents.black as unknown as Record<string, unknown>).authorization).toBeUndefined();
    expect(sanitized.nested).toEqual([{ note: 'uses [REDACTED_KEY]' }]);
    expect(JSON.stringify(sanitized)).not.toContain('top.secret.token');
  });
});

describe('IndexedDB persistence', () => {
  it('saves, lists, reads and deletes benchmark records', async () => {
    const first = withSecret(makeBenchmarkRecord({ id: 'persist-a', timestamp: 2_000 }));
    const second = makeBenchmarkRecord({ id: 'persist-b', timestamp: 1_000 });
    await saveBenchmark(first);
    await saveBenchmark(second);

    expect(await countBenchmarks()).toBe(2);
    const listed = await listBenchmarks();
    expect(listed.map((record) => record.id)).toEqual(['persist-a', 'persist-b']);
    expect(listed[0].agents.white).not.toHaveProperty('apiKey');
    expect((await getBenchmark('persist-a'))?.id).toBe('persist-a');
    expect(await getBenchmark('missing')).toBeUndefined();

    await deleteBenchmark('persist-a');
    expect(await countBenchmarks()).toBe(1);
    expect((await listBenchmarks()).map((record) => record.id)).toEqual(['persist-b']);
  });
});
