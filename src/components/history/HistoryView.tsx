import { Archive, Download, FileJson, FileText, RefreshCw, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { AgentColorDot } from '@/components/common/AgentColorDot';
import { EmptyState } from '@/components/common/EmptyState';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { buildExport, type ExportFormat } from '@/lib/export';
import {
  cn,
  downloadText,
  formatDuration,
  formatNumber,
  formatPercent,
  formatUsd,
  timestampLabel,
} from '@/lib/utils';
import { useBenchmarkStore } from '@/store/benchmarkStore';
import type { BenchmarkRecord } from '@/types';

function outcomeLabel(record: BenchmarkRecord): { label: string; tone: 'default' | 'secondary' | 'destructive' | 'outline' } {
  const outcome = record.outcome;
  if (outcome.kind === 'chess') {
    if (outcome.result === 'draw') return { label: `Draw · ${outcome.reason}`, tone: 'secondary' };
    return { label: `${outcome.result === 'white' ? 'White' : 'Black'} win · ${outcome.reason}`, tone: 'default' };
  }
  if (outcome.kind === 'aborted') return { label: `Stopped · ${outcome.reason}`, tone: 'outline' };
  if (outcome.result === 'forfeit') {
    return { label: `Forfeit · ${outcome.forfeitColor ?? 'agent'} · ${outcome.reason}`, tone: 'destructive' };
  }
  return { label: `Ended · ${outcome.reason}`, tone: 'outline' };
}

function comparisonValue(record: BenchmarkRecord, key: string): string {
  const white = record.metrics.white;
  const black = record.metrics.black;
  switch (key) {
    case 'Outcome':
      return outcomeLabel(record).label;
    case 'Plies':
      return String(record.moves.length);
    case 'Duration':
      return formatDuration(record.durationMs);
    case 'White validity':
      return formatPercent(white.overallMoveValidityRate);
    case 'Black validity':
      return formatPercent(black.overallMoveValidityRate);
    case 'White avg. latency':
      return formatDuration(white.averageMoveLatencyMs);
    case 'Black avg. latency':
      return formatDuration(black.averageMoveLatencyMs);
    case 'Total tokens': {
      const tokenValues = [
        white.totalInputTokens,
        white.totalOutputTokens,
        black.totalInputTokens,
        black.totalOutputTokens,
      ];
      return tokenValues.some((value) => value == null)
        ? 'Unavailable'
        : formatNumber(tokenValues.reduce<number>((sum, value) => sum + (value ?? 0), 0));
    }
    case 'Estimated cost':
      return white.estimatedCostUsd != null && black.estimatedCostUsd != null
        ? formatUsd(white.estimatedCostUsd + black.estimatedCostUsd)
        : 'Unavailable';
    default:
      return 'Unavailable';
  }
}

export function HistoryView() {
  const history = useBenchmarkStore((state) => state.history);
  const historyStatus = useBenchmarkStore((state) => state.historyStatus);
  const historyError = useBenchmarkStore((state) => state.historyError);
  const refreshHistory = useBenchmarkStore((state) => state.refreshHistory);
  const openReplay = useBenchmarkStore((state) => state.openReplay);
  const removeHistoryRecord = useBenchmarkStore((state) => state.removeHistoryRecord);
  const importBenchmarkText = useBenchmarkStore((state) => state.importBenchmarkText);
  const setActiveTab = useBenchmarkStore((state) => state.setActiveTab);
  const [importError, setImportError] = useState<string | null>(null);
  const [exportRecord, setExportRecord] = useState<BenchmarkRecord | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const compareRecords = compareIds
    .map((id) => history.find((record) => record.id === id))
    .filter((record): record is BenchmarkRecord => !!record);

  function toggleCompare(id: string) {
    setCompareIds((current) =>
      current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id].slice(-2),
    );
  }

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setImportError(null);
    try {
      await importBenchmarkText(await file.text());
    } catch (error) {
      setImportError(error instanceof Error ? error.message : String(error));
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  function doExport(record: BenchmarkRecord, format: ExportFormat) {
    const bundle = buildExport(record, format);
    downloadText(bundle.filename, bundle.content, bundle.mimeType);
    setExportRecord(null);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-border pb-2">
        <div>
          <div className="micro-label mb-1">Local benchmark history</div>
          <h1 className="font-serif text-display tracking-tight">Auditable runs, stored in your browser</h1>
        </div>
        <div className="flex items-center gap-1.5">
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(event) => void handleFile(event.target.files?.[0])}
          />
          <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
            <Upload /> Import JSON
          </Button>
          <Button variant="outline" size="sm" onClick={() => void refreshHistory()} disabled={historyStatus === 'loading'}>
            <RefreshCw className={cn(historyStatus === 'loading' && 'animate-spin')} /> Refresh
          </Button>
        </div>
      </div>

      {importError ? <Alert tone="danger">{importError}</Alert> : null}
      {historyError ? <Alert tone="danger">{historyError}</Alert> : null}

      {compareRecords.length === 2 ? (
        <section className="border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
            <span className="micro-label text-foreground">Compare two benchmarks</span>
            <Button variant="ghost" size="sm" onClick={() => setCompareIds([])}>Clear</Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left">
              <thead>
                <tr className="border-b border-border">
                  <th className="micro-label px-3 py-2 font-normal">Metric</th>
                  {compareRecords.map((record) => (
                    <th key={record.id} className="micro-label px-3 py-2 font-normal">
                      {record.id.slice(0, 10)} · {record.agents.white.model} vs {record.agents.black.model}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {['Outcome', 'Plies', 'Duration', 'White validity', 'Black validity', 'White avg. latency', 'Black avg. latency', 'Total tokens', 'Estimated cost'].map((key) => (
                  <tr key={key} className="border-b border-border last:border-b-0">
                    <td className="px-3 py-1.5 text-caption text-muted-foreground">{key}</td>
                    {compareRecords.map((record) => (
                      <td key={record.id} className="px-3 py-1.5 font-mono text-caption">{comparisonValue(record, key)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {!history.length ? (
        <EmptyState
          title="No saved benchmarks"
          description={
            historyStatus === 'loading'
              ? 'Loading local records from IndexedDB…'
              : 'Completed and forfeited benchmarks are saved automatically in IndexedDB. You can also import a JSON export.'
          }
          action={
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
              <Upload /> Import a benchmark
            </Button>
          }
        />
      ) : (
        <div className="border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
            <div className="flex items-center gap-2">
              <Archive className="size-3 text-muted-foreground" />
              <span className="micro-label text-foreground">Saved records</span>
            </div>
            <span className="font-mono text-micro text-muted-foreground">{history.length} record{history.length === 1 ? '' : 's'}</span>
          </div>
          <div className="divide-y divide-border">
            {history.map((record) => {
              const outcome = outcomeLabel(record);
              const checked = compareIds.includes(record.id);
              return (
                <article key={record.id} className="grid gap-2 px-3 py-3 hover:bg-secondary/25 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1.6fr)_140px_180px] lg:items-center">
                  <div className="flex min-w-0 items-start gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCompare(record.id)}
                      aria-label={`Select ${record.id} for comparison`}
                      className="focus-ring mt-1 size-3 accent-foreground"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Badge variant={outcome.tone}>{outcome.label}</Badge>
                      </div>
                      <div className="mt-1 truncate font-mono text-micro text-muted-foreground">
                        {timestampLabel(record.timestamp)} · {record.id}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-3 font-mono text-micro text-muted-foreground">
                        <span>{record.moves.length} plies</span>
                        <span>{formatDuration(record.durationMs)}</span>
                        <span>{record.settings.mode}</span>
                      </div>
                    </div>
                  </div>

                  <div className="min-w-0 font-mono text-micro leading-relaxed text-muted-foreground">
                    <div className="flex items-center gap-1.5"><AgentColorDot color="white" className="text-micro" /><span className="truncate"><span className="text-foreground">{record.agents.white.label}</span> · {record.agents.white.model}</span></div>
                    <div className="flex items-center gap-1.5"><AgentColorDot color="black" className="text-micro" /><span className="truncate"><span className="text-foreground">{record.agents.black.label}</span> · {record.agents.black.model}</span></div>
                    <div className="mt-1 flex gap-3">
                      <span>validity {formatPercent(record.metrics.white.overallMoveValidityRate)} / {formatPercent(record.metrics.black.overallMoveValidityRate)}</span>
                      <span>
                        {[
                          record.metrics.white.totalInputTokens,
                          record.metrics.white.totalOutputTokens,
                          record.metrics.black.totalInputTokens,
                          record.metrics.black.totalOutputTokens,
                        ].some((value) => value == null)
                          ? 'tokens n/a'
                          : `${formatNumber(
                              (record.metrics.white.totalInputTokens ?? 0) +
                                (record.metrics.white.totalOutputTokens ?? 0) +
                                (record.metrics.black.totalInputTokens ?? 0) +
                                (record.metrics.black.totalOutputTokens ?? 0),
                            )} tok`}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => openReplay(record)}>Replay</Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        openReplay(record);
                        setActiveTab('inspector');
                      }}
                    >
                      Inspect
                    </Button>
                  </div>

                  <div className="flex flex-wrap items-center justify-start gap-1 lg:justify-end">
                    <Button size="icon-sm" variant="ghost" aria-label="Export benchmark" onClick={() => setExportRecord(record)}>
                      <Download />
                    </Button>
                    {deleteConfirmId === record.id ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline-danger"
                          onClick={() => {
                            void removeHistoryRecord(record.id).then(() => setDeleteConfirmId(null));
                          }}
                        >
                          Confirm
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setDeleteConfirmId(null)}>Cancel</Button>
                      </>
                    ) : (
                      <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setDeleteConfirmId(record.id)}>
                        Delete
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      <Dialog open={!!exportRecord} onOpenChange={(open) => !open && setExportRecord(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Export benchmark</DialogTitle>
            <DialogDescription>
              {exportRecord
                ? `${exportRecord.id} · ${exportRecord.moves.length} plies. Credentials are never included.`
                : ''}
            </DialogDescription>
          </DialogHeader>
          {exportRecord ? (
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['json', 'JSON', 'Complete record for import, replay and comparison', FileJson],
                  ['csv', 'CSV', 'Turn-level table for spreadsheets', FileText],
                  ['pgn', 'PGN', 'Portable chess notation with benchmark headers', FileText],
                  ['html', 'HTML report', 'Self-contained visual report', FileText],
                ] as const
              ).map(([format, label, description, Icon]) => (
                <button key={format} type="button" className="focus-ring flex flex-col items-start gap-1 border border-border bg-card p-3 text-left hover:bg-secondary" onClick={() => doExport(exportRecord, format)}>
                  <Icon className="size-4" />
                  <span className="text-caption font-medium">{label}</span>
                  <span className="text-micro leading-relaxed text-muted-foreground">{description}</span>
                </button>
              ))}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
