import { PlugZap } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CacheOptionsField } from '@/components/common/CacheOptionsField';
import { ContextWindowField } from '@/components/common/ContextWindowField';
import { RetryOptionsField } from '@/components/common/RetryOptionsField';
import {
  DEFAULT_MAX_REQUEST_RETRIES,
  MAX_OUTPUT_TOKENS_LIMIT,
  MAX_REQUEST_RETRIES_LIMIT,
  MAX_REQUEST_TIMEOUT_MS,
  MIN_REQUEST_TIMEOUT_MS,
} from '@/lib/agents';
import type { ConnectionProbeResult } from '@/lib/agentRuntime';
import { REASONING_EFFORTS } from '@/lib/constants';
import { hostSummary } from '@/lib/utils';
import { useBenchmarkStore } from '@/store/benchmarkStore';
import type { AgentColor, AgentConfig, ReasoningEffort } from '@/types';

function numberValue(value: string): number | null {
  if (value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

type DraftFields = Omit<AgentConfig, 'id' | 'apiKey'>;

export function AgentConfigDialog({
  color,
  open,
  onOpenChange,
}: {
  color: AgentColor;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const agent = useBenchmarkStore((state) => state.agents[color]);
  const updateAgent = useBenchmarkStore((state) => state.updateAgent);

  const [draft, setDraft] = useState<DraftFields>(() => ({
    label: agent.label,
    model: agent.model,
    baseUrl: agent.baseUrl,
    reasoningEffort: agent.reasoningEffort,
    maxOutputTokens: agent.maxOutputTokens,
    requestTimeoutMs: agent.requestTimeoutMs,
    maxIllegalAttempts: agent.maxIllegalAttempts,
    temperature: agent.temperature,
    contextWindowTokens: agent.contextWindowTokens ?? null,
    maxRequestRetries: agent.maxRequestRetries ?? DEFAULT_MAX_REQUEST_RETRIES,
    retryBackoffMs: agent.retryBackoffMs ?? 800,
    retryOnApiError: agent.retryOnApiError ?? true,
    retryOnTimeout: agent.retryOnTimeout ?? true,
    retryOnMaxTurns: agent.retryOnMaxTurns ?? true,
    inputPricePerMillion: agent.inputPricePerMillion,
    outputPricePerMillion: agent.outputPricePerMillion,
    cachedInputPricePerMillion: agent.cachedInputPricePerMillion,
  }));
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [clearKey, setClearKey] = useState(false);
  const [probe, setProbe] = useState<ConnectionProbeResult | null>(null);
  const [probing, setProbing] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDraft({
      label: agent.label,
      model: agent.model,
      baseUrl: agent.baseUrl,
      reasoningEffort: agent.reasoningEffort,
      maxOutputTokens: agent.maxOutputTokens,
      requestTimeoutMs: agent.requestTimeoutMs,
      maxIllegalAttempts: agent.maxIllegalAttempts,
      temperature: agent.temperature,
      contextWindowTokens: agent.contextWindowTokens ?? null,
      retryOnApiError: agent.retryOnApiError ?? true,
      retryOnTimeout: agent.retryOnTimeout ?? true,
      retryOnMaxTurns: agent.retryOnMaxTurns ?? true,
      maxRequestRetries: agent.maxRequestRetries ?? DEFAULT_MAX_REQUEST_RETRIES,
      retryBackoffMs: agent.retryBackoffMs ?? 800,
      inputPricePerMillion: agent.inputPricePerMillion,
      outputPricePerMillion: agent.outputPricePerMillion,
      cachedInputPricePerMillion: agent.cachedInputPricePerMillion,
    });
    setApiKeyDraft('');
    setClearKey(false);
    setProbe(null);
    setProbing(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- snapshot store config on open only; agent changes while editing must not overwrite the draft
  }, [open, color]);

  function patch(changes: Partial<DraftFields>) {
    setDraft((current) => ({ ...current, ...changes }));
  }

  async function testConnection() {
    setProbing(true);
    setProbe(null);
    try {
      const { probeApiConnection } = await import('@/lib/agentRuntime');
      const merged: AgentConfig = {
        ...agent,
        ...draft,
        apiKey: clearKey ? '' : apiKeyDraft || agent.apiKey,
      };
      setProbe(await probeApiConnection(merged));
    } finally {
      setProbing(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updateAgent(color, {
      ...draft,
      ...(apiKeyDraft ? { apiKey: apiKeyDraft } : clearKey ? { apiKey: '' } : {}),
    });
    onOpenChange(false);
  }

  const prefix = `agent-${color}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{color === 'white' ? 'White agent settings' : 'Black agent settings'}</DialogTitle>
          <DialogDescription>
            {agent.model || 'No model'} · {hostSummary(agent.baseUrl) || 'No base URL'}
            {agent.apiKey ? ' · key stored in memory' : ''}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit}>
          <div className="grid max-h-[70vh] gap-2.5 overflow-y-auto pr-1">
            <div className="grid gap-1">
              <Label htmlFor={`${prefix}-label`}>Display label</Label>
              <Input
                id={`${prefix}-label`}
                value={draft.label}
                onChange={(event) => patch({ label: event.target.value })}
                placeholder="Agent label"
              />
            </div>

            <div className="grid gap-1">
              <Label htmlFor={`${prefix}-model`}>Model</Label>
              <Input
                id={`${prefix}-model`}
                value={draft.model}
                onChange={(event) => patch({ model: event.target.value })}
                placeholder="gpt-5.1"
                spellCheck={false}
              />
            </div>

            <div className="grid gap-1">
              <Label htmlFor={`${prefix}-base-url`}>API base URL</Label>
              <Input
                id={`${prefix}-base-url`}
                value={draft.baseUrl}
                onChange={(event) => patch({ baseUrl: event.target.value })}
                placeholder="https://api.openai.com/v1"
                spellCheck={false}
              />
            </div>

            <div className="grid gap-1">
              <Label htmlFor={`${prefix}-api-key`}>API key</Label>
              <Input
                id={`${prefix}-api-key`}
                type="password"
                value={apiKeyDraft}
                onChange={(event) => {
                  setApiKeyDraft(event.target.value);
                  if (event.target.value) setClearKey(false);
                }}
                placeholder={agent.apiKey ? 'Stored in memory - type to replace' : 'Paste API key (memory only)'}
                autoComplete="off"
                spellCheck={false}
              />
              <p className="font-mono text-micro leading-relaxed text-muted-foreground">
                Keys stay in this tab&apos;s memory only - never saved to IndexedDB, localStorage or exports.
              </p>
              {agent.apiKey ? (
                <label
                  htmlFor={`${prefix}-clear-key`}
                  className="mt-0.5 flex cursor-pointer items-center gap-2 text-caption text-muted-foreground"
                >
                  <input
                    id={`${prefix}-clear-key`}
                    type="checkbox"
                    checked={clearKey}
                    disabled={Boolean(apiKeyDraft)}
                    onChange={(event) => setClearKey(event.target.checked)}
                    className="size-3 accent-foreground"
                  />
                  Remove stored key
                </label>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="grid min-w-0 gap-1">
                <Label htmlFor={`${prefix}-reasoning-effort`}>Reasoning effort</Label>
                <Select
                  value={draft.reasoningEffort}
                  onValueChange={(value) => patch({ reasoningEffort: value as ReasoningEffort })}
                >
                  <SelectTrigger id={`${prefix}-reasoning-effort`} aria-label="Reasoning effort">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {REASONING_EFFORTS.map((effort) => (
                      <SelectItem key={effort.value} value={effort.value}>
                        {effort.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid min-w-0 gap-1">
                <Label htmlFor={`${prefix}-temperature`}>Temperature</Label>
                <Input
                  id={`${prefix}-temperature`}
                  type="number"
                  min={0}
                  max={2}
                  step={0.1}
                  value={draft.temperature ?? ''}
                  placeholder="Provider default"
                  onChange={(event) => patch({ temperature: numberValue(event.target.value) })}
                />
                <p className="text-micro leading-snug text-muted-foreground">
                  Higher = more varied moves between runs. Blank lets the provider
                  pick (often near-deterministic, so games repeat the same opening).
                </p>
              </div>

              <div className="grid min-w-0 gap-1">
                <Label htmlFor={`${prefix}-max-tokens`}>Max output tokens</Label>
                <Input
                  id={`${prefix}-max-tokens`}
                  type="number"
                  min={64}
                  max={MAX_OUTPUT_TOKENS_LIMIT}
                  value={draft.maxOutputTokens}
                  onChange={(event) =>
                    patch({ maxOutputTokens: numberValue(event.target.value) ?? 0 })
                  }
                />
              </div>

              <div className="grid min-w-0 gap-1">
                <Label htmlFor={`${prefix}-timeout`}>Timeout (ms)</Label>
                <Input
                  id={`${prefix}-timeout`}
                  type="number"
                  min={MIN_REQUEST_TIMEOUT_MS}
                  max={MAX_REQUEST_TIMEOUT_MS}
                  step={1000}
                  value={draft.requestTimeoutMs}
                  onChange={(event) =>
                    patch({ requestTimeoutMs: numberValue(event.target.value) ?? 0 })
                  }
                />
                <p className="text-micro leading-snug text-muted-foreground">
                  Minimum and default 600000 (10 minutes); up to 3600000 (60 minutes).
                </p>
              </div>

              <ContextWindowField
                idPrefix={prefix}
                value={draft.contextWindowTokens}
                onChange={(contextWindowTokens) => patch({ contextWindowTokens })}
              />

              <div className="grid min-w-0 gap-1">
                <Label htmlFor={`${prefix}-attempts`}>Max attempts</Label>
                <Input
                  id={`${prefix}-attempts`}
                  type="number"
                  min={1}
                  max={20}
                  value={draft.maxIllegalAttempts}
                  onChange={(event) =>
                    patch({ maxIllegalAttempts: numberValue(event.target.value) ?? 1 })
                  }
                />
              </div>

              <div className="grid min-w-0 gap-1">
                <Label htmlFor={`${prefix}-max-retries`}>Request retries</Label>
                <Input
                  id={`${prefix}-max-retries`}
                  type="number"
                  min={0}
                  max={MAX_REQUEST_RETRIES_LIMIT}
                  step={1}
                  value={draft.maxRequestRetries ?? DEFAULT_MAX_REQUEST_RETRIES}
                  onChange={(event) =>
                    patch({ maxRequestRetries: numberValue(event.target.value) ?? 0 })
                  }
                />
              </div>

              <div className="grid min-w-0 gap-1">
                <Label htmlFor={`${prefix}-retry-backoff`}>Retry backoff base (ms)</Label>
                <Input
                  id={`${prefix}-retry-backoff`}
                  type="number"
                  min={0}
                  step={100}
                  value={draft.retryBackoffMs ?? 800}
                  onChange={(event) =>
                    patch({ retryBackoffMs: numberValue(event.target.value) ?? 0 })
                  }
                />
              </div>

              <RetryOptionsField idPrefix={prefix} value={draft} onChange={patch} />

              <CacheOptionsField idPrefix={prefix} value={draft} onChange={patch} />
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={probing}
                onClick={() => void testConnection()}
              >
                <PlugZap />
                {probing ? 'Probing…' : 'Probe connection'}
              </Button>
              <span className="font-mono text-micro leading-relaxed text-muted-foreground">
                Uses unsaved values in this dialog.
              </span>
            </div>

            {probe ? (
              <Alert tone={probe.ok ? 'success' : 'danger'} role="status" className="font-mono text-micro">
                {probe.message}
              </Alert>
            ) : null}

            <details className="border-t border-border pt-2">
              <summary className="micro-label cursor-pointer list-none text-muted-foreground">
                Cost estimation (optional)
              </summary>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {(
                  [
                    ['inputPricePerMillion', 'Input $/1M'],
                    ['outputPricePerMillion', 'Output $/1M'],
                    ['cachedInputPricePerMillion', 'Cached $/1M'],
                  ] as const
                ).map(([field, label]) => (
                  <div key={field} className="grid min-w-0 gap-1">
                    <Label htmlFor={`${prefix}-${field}`} className="truncate">
                      {label}
                    </Label>
                    <Input
                      id={`${prefix}-${field}`}
                      type="number"
                      min={0}
                      step={0.01}
                      value={draft[field] ?? ''}
                      placeholder="n/a"
                      onChange={(event) => patch({ [field]: numberValue(event.target.value) })}
                    />
                  </div>
                ))}
              </div>
              <p className="mt-2 text-micro leading-relaxed text-muted-foreground">
                Cost is marked unavailable until input and output pricing are supplied. Cached tokens use the input rate when no cached rate is set.
              </p>
            </details>
          </div>

          <DialogFooter className="pt-3">
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit">Save settings</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
