import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { redactSecrets } from '@/lib/utils';
import type { BenchmarkRecord } from '@/types';

const DB_NAME = 'gambit-ledger';
const DB_VERSION = 1;
const STORE = 'benchmarks';

interface GambitDB extends DBSchema {
  [STORE]: {
    key: string;
    value: BenchmarkRecord;
    indexes: { 'by-timestamp': number };
  };
}

let databasePromise: Promise<IDBPDatabase<GambitDB>> | null = null;

function database(): Promise<IDBPDatabase<GambitDB>> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is not available in this browser context.'));
  }
  databasePromise ??= openDB<GambitDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      const store = db.createObjectStore(STORE, { keyPath: 'id' });
      store.createIndex('by-timestamp', 'timestamp');
    },
  });
  return databasePromise;
}

const SECRET_KEYS = new Set([
  'apikey',
  'api_key',
  'authorization',
  'accesstoken',
  'access_token',
  'secret',
  'password',
]);

function sanitizeValue(value: unknown): unknown {
  if (typeof value === 'string') return redactSecrets(value);
  if (Array.isArray(value)) return value.map((entry) => sanitizeValue(entry));
  if (value && typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [entryKey, entryValue] of Object.entries(value)) {
      if (SECRET_KEYS.has(entryKey.toLowerCase())) continue;
      output[entryKey] = sanitizeValue(entryValue);
    }
    return output;
  }
  return value;
}

export function sanitizeBenchmarkRecord(record: BenchmarkRecord): BenchmarkRecord {
  return sanitizeValue(record) as BenchmarkRecord;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function parseBenchmarkImport(text: string): BenchmarkRecord {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }
  if (!isObject(parsed)) throw new Error('The benchmark file must contain a JSON object.');
  const candidate = parsed.format === 'gambit-ledger-benchmark' && isObject(parsed.benchmark)
    ? parsed.benchmark
    : parsed;
  if (!isObject(candidate)) throw new Error('No benchmark record was found.');
  if (typeof candidate.id !== 'string' || !candidate.id) throw new Error('Benchmark ID is missing.');
  if (typeof candidate.timestamp !== 'number') throw new Error('Benchmark timestamp is missing.');
  if (typeof candidate.protocolVersion !== 'string') throw new Error('Protocol version is missing.');
  if (!isObject(candidate.agents) || !isObject(candidate.agents.white) || !isObject(candidate.agents.black)) {
    throw new Error('Agent snapshots are missing.');
  }
  if (!Array.isArray(candidate.moves)) throw new Error('Move history is missing.');
  if (!Array.isArray(candidate.stateHistory) || candidate.stateHistory.length === 0) {
    throw new Error('Board state history is missing.');
  }
  if (!candidate.stateHistory.every((state) => isObject(state) && typeof state.fen === 'string')) {
    throw new Error('Board state history is malformed.');
  }
  if (!Array.isArray(candidate.turns)) throw new Error('Turn telemetry is missing.');
  if (!isObject(candidate.outcome) || typeof candidate.outcome.reason !== 'string') {
    throw new Error('Benchmark outcome is missing.');
  }
  if (!isObject(candidate.metrics) || !isObject(candidate.metrics.white) || !isObject(candidate.metrics.black)) {
    throw new Error('Benchmark metrics are missing.');
  }
  return sanitizeBenchmarkRecord(candidate as unknown as BenchmarkRecord);
}

export async function saveBenchmark(record: BenchmarkRecord): Promise<void> {
  const db = await database();
  await db.put(STORE, sanitizeBenchmarkRecord(record));
}

export async function listBenchmarks(): Promise<BenchmarkRecord[]> {
  const db = await database();
  const records = await db.getAllFromIndex(STORE, 'by-timestamp');
  return records.sort((a, b) => b.timestamp - a.timestamp);
}

export async function getBenchmark(id: string): Promise<BenchmarkRecord | undefined> {
  const db = await database();
  return db.get(STORE, id);
}

export async function deleteBenchmark(id: string): Promise<void> {
  const db = await database();
  await db.delete(STORE, id);
}

export async function countBenchmarks(): Promise<number> {
  const db = await database();
  return db.count(STORE);
}
