import { RefreshCw, ScanSearch } from 'lucide-react';
import { AgentColorDot } from '@/components/common/AgentColorDot';
import { CopyButton } from '@/components/common/CopyButton';
import { EmptyState } from '@/components/common/EmptyState';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { humanReadableBoard } from '@/lib/chess';
import { cn, formatDuration, formatNumber, formatPercent } from '@/lib/utils';
import { useBenchmarkStore } from '@/store/benchmarkStore';
import type { AgentColor, TurnAttempt, TurnRecord } from '@/types';

function JsonBlock({ value, label }: { value: unknown; label: string }) {
  const text = JSON.stringify(value, null, 2);
  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="micro-label">{label}</span>
        <CopyButton value={text} />
      </div>
      <pre className="prompt-block max-h-[420px] overflow-auto">{text}</pre>
    </div>
  );
}

function PromptBlock({ value, label }: { value: string; label: string }) {
  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="micro-label">{label}</span>
        <CopyButton value={value} />
      </div>
      <pre className="prompt-block max-h-[560px] overflow-auto">{value}</pre>
    </div>
  );
}

function colorBadge(color: AgentColor) {
  return <AgentColorDot color={color} />;
}

// The retry fields are optional on TurnAttempt and may be absent from older snapshots.
type RetryInfo = { retryCount?: number; retryDelaysMs?: number[] };

function retryInfo(attempt: TurnAttempt): RetryInfo {
  return attempt as TurnAttempt & RetryInfo;
}

function totalRetries(turn: TurnRecord): number {
  return turn.attempts.reduce((sum, attempt) => sum + (retryInfo(attempt).retryCount ?? 0), 0);
}

/**
 * Cache telemetry wording: a SENT hint is not a HIT. Only the provider-
 * reported cached-token count proves reuse; missing usage stays "not reported".
 */
function cacheSummary(attempt: TurnAttempt): { text: string; reported: boolean } {
  const cached = attempt.usage.cachedInputTokens;
  const input = attempt.usage.inputTokens;
  const hint = attempt.cacheHint;
  const hintText = hint?.sent ? `hint sent (${hint.kind})` : 'no explicit hint';
  const hitText = cached == null ? 'cache hit not reported' : `cached ${formatNumber(cached)}`;
  const uncachedText =
    input != null && cached != null ? ` · uncached ${formatNumber(Math.max(0, input - cached))}` : '';
  return { text: `${hintText} · ${hitText}${uncachedText}`, reported: cached != null };
}

function TurnListItem({
  turn,
  selected,
  onSelect,
}: {
  turn: TurnRecord;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button type="button" onClick={onSelect} className={cn(
        'focus-ring flex w-full items-center gap-2 border-b border-border px-2.5 py-2 text-left last:border-b-0 hover:bg-secondary/50',
        selected && 'bg-secondary',
      )}>
      {colorBadge(turn.color)}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-micro text-muted-foreground">{turn.plyAtStart + 1}</span>
          <span className="truncate text-label font-medium">{turn.acceptedMove?.san ?? turn.status}</span>
          {totalRetries(turn) > 0 ? (
            <span
              className="flex shrink-0 items-center gap-0.5 font-mono text-micro text-muted-foreground"
              title="This turn required request retries"
            >
              <RefreshCw className="size-2.5" aria-hidden="true" />
              retry
            </span>
          ) : null}
        </div>
        <div className="truncate font-mono text-micro text-muted-foreground">
          {turn.attempts.length} attempt{turn.attempts.length === 1 ? '' : 's'} · {formatDuration(turn.latencyMs)}
        </div>
      </div>
      <Badge variant={turn.status === 'accepted' ? 'outline' : turn.status === 'failed' ? 'destructive' : 'secondary'}>
        {turn.status}
      </Badge>
    </button>
  );
}

export function ExecutionInspector() {
  const snapshot = useBenchmarkStore((state) => state.snapshot);
  const replayRecord = useBenchmarkStore((state) => state.replayRecord);
  const selectedTurnId = useBenchmarkStore((state) => state.selectedTurnId);
  const setSelectedTurnId = useBenchmarkStore((state) => state.setSelectedTurnId);
  const agents = useBenchmarkStore((state) => state.agents);

  const turns = replayRecord?.turns ?? snapshot?.turns ?? [];
  const selectedTurn = turns.find((turn) => turn.id === selectedTurnId) ?? turns.at(-1) ?? null;
  const agentForTurn = selectedTurn
    ? (replayRecord?.agents[selectedTurn.color] ??
      snapshot?.agents[selectedTurn.color] ??
      agents[selectedTurn.color])
    : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-border pb-2">
        <div>
          <div className="micro-label mb-1">Execution inspector</div>
          <h1 className="font-serif text-2xl tracking-tight">Every prompt, attempt and validation</h1>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline">{turns.length} turns</Badge>
          {selectedTurn ? <Badge variant="secondary">ply {selectedTurn.plyAtStart + 1}</Badge> : null}
        </div>
      </div>

      {!turns.length ? (
        <EmptyState
          title="No turns to inspect"
          description="Start a benchmark or open a saved game. Each turn will expose its exact prompts, state history, tool arguments, validation response and usage."
        />
      ) : (
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="max-h-[calc(100vh-180px)] overflow-y-auto border border-border bg-card">
            <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-card px-2.5 py-2">
              <ScanSearch className="size-3 text-muted-foreground" />
              <span className="micro-label text-foreground">Turns</span>
            </div>
            {turns.map((turn) => (
              <TurnListItem
                key={turn.id}
                turn={turn}
                selected={turn.id === selectedTurn?.id}
                onSelect={() => setSelectedTurnId(turn.id)}
              />
            ))}
          </aside>

          {selectedTurn && agentForTurn ? (
            <section className="min-w-0 border border-border bg-card">
              <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2.5">
                {colorBadge(selectedTurn.color)}
                <div className="min-w-0">
                  <div className="truncate text-caption font-medium">
                    {agentForTurn.label} · {agentForTurn.model}
                  </div>
                  <div className="font-mono text-micro uppercase tracking-[0.08em] text-muted-foreground">
                    turn {selectedTurn.turnNumber} · ply {selectedTurn.plyAtStart + 1} · {selectedTurn.status}
                  </div>
                </div>
                <div className="ml-auto flex flex-wrap items-center gap-2 font-mono text-micro text-muted-foreground">
                  <span>{selectedTurn.attempts.length} attempts</span>
                  <span>{formatDuration(selectedTurn.latencyMs)}</span>
                  <span>{formatNumber(selectedTurn.usage.totalTokens)} tokens</span>
                </div>
              </div>

              <Tabs defaultValue="execution" className="p-3">
                <TabsList className="w-full justify-start">
                  <TabsTrigger value="execution">Execution</TabsTrigger>
                  <TabsTrigger value="prompt">Prompt</TabsTrigger>
                  <TabsTrigger value="context">Context</TabsTrigger>
                  <TabsTrigger value="usage">Usage</TabsTrigger>
                </TabsList>

                <TabsContent value="execution" className="mt-3 grid gap-3">
                  {selectedTurn.attempts.map((attempt) => (
                    <div key={attempt.id} className="border border-border">
                      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-secondary/40 px-2.5 py-2">
                        <span className="font-mono text-micro uppercase tracking-[0.08em]">Attempt {attempt.attemptNumber}</span>
                        <Badge variant={attempt.response?.valid ? 'success' : 'destructive'}>
                          {attempt.response?.valid ? 'accepted' : attempt.failureKind ?? 'no tool call'}
                        </Badge>
                        <span className="ml-auto font-mono text-micro text-muted-foreground">
                          {formatDuration(attempt.durationMs)} · {attempt.toolCallCount} call{attempt.toolCallCount === 1 ? '' : 's'} · tool at {formatDuration(attempt.toolCallAt ? attempt.toolCallAt - attempt.startedAt : null)} · {formatNumber(attempt.usage.totalTokens)} tok
                        </span>
                      </div>
                      <div className="grid gap-3 p-3">
                        {(retryInfo(attempt).retryCount ?? 0) > 0 ? (
                          <div className="flex items-center gap-1.5 font-mono text-micro text-muted-foreground">
                            <RefreshCw className="size-3" aria-hidden="true" />
                            <span>
                              Request retries: {retryInfo(attempt).retryCount}
                              {retryInfo(attempt).retryDelaysMs?.length
                                ? ` (backoff ${retryInfo(attempt).retryDelaysMs!.map((delay) => `${delay}ms`).join(', ')})`
                                : ''}
                            </span>
                          </div>
                        ) : null}
                        <div className="flex items-center gap-1.5 font-mono text-micro text-muted-foreground">
                          <span className="micro-label">Cache</span>
                          <span>{cacheSummary(attempt).text}</span>
                          {cacheSummary(attempt).reported ? null : (
                            <Badge variant="outline">not reported</Badge>
                          )}
                        </div>
                        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                          <JsonBlock label="Tool call arguments" value={attempt.rawArguments ?? 'No tool call observed'} />
                          <JsonBlock label="Validation response" value={attempt.response ?? 'No validation response'} />
                        </div>
                        {attempt.toolCallOutcomes && attempt.toolCallOutcomes.length > 1 ? (
                          <div>
                            <div className="micro-label mb-1">Tool call ledger · {attempt.toolCallOutcomes.length} calls</div>
                            <div className="grid gap-1">
                              {attempt.toolCallOutcomes.map((call, index) => (
                                <pre key={index} className="prompt-block max-h-40 overflow-auto">
                                  {JSON.stringify(
                                    {
                                      call: index + 1,
                                      arguments: call.arguments,
                                      valid: call.response.valid,
                                      failureKind: call.failureKind,
                                      response: call.response,
                                    },
                                    null,
                                    2,
                                  )}
                                </pre>
                              ))}
                            </div>
                          </div>
                        ) : null}
                        {attempt.internalReason ? (
                          <div className="border border-border bg-secondary/40 px-2 py-1.5 font-mono text-micro text-muted-foreground">
                            Internal validation reason: {attempt.internalReason}
                          </div>
                        ) : null}
                        {attempt.error ? (
                          <Alert tone="danger" className="px-2 py-1.5">
                            {attempt.error}
                          </Alert>
                        ) : null}
                        <div>
                          <div className="mb-1 flex items-center justify-between">
                            <span className="micro-label">Model message text (when exposed)</span>
                          </div>
                          {attempt.modelText.length ? (
                            <pre className="prompt-block max-h-48 overflow-auto">{attempt.modelText.join('\n')}</pre>
                          ) : (
                            <div className="border border-dashed border-border px-2 py-3 text-micro text-muted-foreground">
                              No message text was exposed by the provider for this attempt.
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                  {!selectedTurn.attempts.length ? (
                    <div className="border border-dashed border-border px-3 py-5 text-micro text-muted-foreground">
                      This turn has no recorded attempts.
                    </div>
                  ) : null}
                </TabsContent>

                <TabsContent value="prompt" className="mt-3 grid gap-3">
                  <PromptBlock label="System prompt (exact, rendered)" value={selectedTurn.systemPrompt} />
                  {selectedTurn.attempts.map((attempt) => (
                    <PromptBlock
                      key={attempt.id}
                      label={`Turn prompt · attempt ${attempt.attemptNumber} (exact)`}
                      value={attempt.turnPrompt}
                    />
                  ))}
                  <p className="text-micro leading-relaxed text-muted-foreground">
                    Prompts are recorded verbatim and are not truncated. A context-window failure is reported as a benchmark failure rather than silently truncating the prompt.
                  </p>
                </TabsContent>

                <TabsContent value="context" className="mt-3 grid gap-3">
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <span className="micro-label">Current board sent (human-readable)</span>
                      <CopyButton value={humanReadableBoard(selectedTurn.context.currentState.board)} />
                    </div>
                    <pre className="prompt-block">{humanReadableBoard(selectedTurn.context.currentState.board)}</pre>
                  </div>
                  <JsonBlock label="AgentTurnContext.currentState" value={selectedTurn.context.currentState} />
                  <JsonBlock label={`stateHistory · ${selectedTurn.context.stateHistory.length} positions`} value={selectedTurn.context.stateHistory} />
                  <JsonBlock label="Accepted move history (SAN)" value={selectedTurn.context.moveHistory} />
                </TabsContent>

                <TabsContent value="usage" className="mt-3 grid gap-3">
                  <div className="overflow-x-auto border border-border">
                    <table className="w-full min-w-[620px] border-collapse text-left">
                      <thead>
                        <tr className="border-b border-border">
                          {['Attempt', 'Tool calls', 'Retries', 'Input', 'Output', 'Reasoning', 'Cached', 'Total', 'Requests'].map((label) => (
                            <th key={label} className="micro-label px-2.5 py-2 font-normal">
                              {label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {selectedTurn.attempts.map((attempt) => (
                          <tr key={attempt.id} className="border-b border-border last:border-b-0">
                            <td className="px-2.5 py-1.5 font-mono text-micro">{attempt.attemptNumber}</td>
                            <td className="px-2.5 py-1.5 font-mono text-micro">{attempt.toolCallCount}</td>
                            <td className="px-2.5 py-1.5 font-mono text-micro">{retryInfo(attempt).retryCount ?? 0}</td>
                            <td className="px-2.5 py-1.5 font-mono text-micro">{formatNumber(attempt.usage.inputTokens)}</td>
                            <td className="px-2.5 py-1.5 font-mono text-micro">{formatNumber(attempt.usage.outputTokens)}</td>
                            <td className="px-2.5 py-1.5 font-mono text-micro">{formatNumber(attempt.usage.reasoningTokens)}</td>
                            <td className="px-2.5 py-1.5 font-mono text-micro">{formatNumber(attempt.usage.cachedInputTokens)}</td>
                            <td className="px-2.5 py-1.5 font-mono text-micro">{formatNumber(attempt.usage.totalTokens)}</td>
                            <td className="px-2.5 py-1.5 font-mono text-micro">{formatNumber(attempt.usage.requests)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                    {[
                      ['First tool call', formatDuration(selectedTurn.timeToFirstToolCallMs)],
                      ['Turn latency', formatDuration(selectedTurn.latencyMs)],
                      ['Total tokens', formatNumber(selectedTurn.usage.totalTokens)],
                      ['Avg. validity', formatPercent(selectedTurn.attempts.length ? selectedTurn.attempts.filter((attempt) => attempt.response?.valid).length / selectedTurn.attempts.length : null)],
                    ].map(([label, value]) => (
                      <div key={label} className="border border-border p-2">
                        <div className="micro-label mb-1">{label}</div>
                        <div className="font-mono text-label">{value}</div>
                      </div>
                    ))}
                  </div>
                  <p className="text-micro leading-relaxed text-muted-foreground">
                    Unsupported provider metrics are shown as “Unavailable”, never as zero. Reasoning tokens are only present when the provider reports them.
                  </p>
                </TabsContent>
              </Tabs>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
