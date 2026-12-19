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
  validateAgentConfig,
} from '@/lib/agents';
import { REASONING_EFFORTS } from '@/lib/constants';
import type { AgentConfig, ReasoningEffort } from '@/types';

function numberValue(value: string): number | null {
  if (value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function EntrantDialog({
  open,
  onOpenChange,
  mode,
  initialConfig,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'create' | 'edit';
  initialConfig: AgentConfig;
  onSubmit: (config: AgentConfig) => void;
}) {
  const [draft, setDraft] = useState<AgentConfig>(initialConfig);
  const [keyInput, setKeyInput] = useState('');
  const [clearKey, setClearKey] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDraft(initialConfig);
    setKeyInput('');
    setClearKey(false);
  }, [open, initialConfig]);

  const hasExistingKey = Boolean(draft.apiKey);
  const effectiveKey = clearKey ? '' : keyInput.trim() || draft.apiKey;
  const errors = validateAgentConfig({ ...draft, apiKey: effectiveKey }).filter(
    (message) => !message.startsWith('API key'),
  );
  const canSubmit = errors.length === 0;

  function patch(changes: Partial<AgentConfig>) {
    setDraft((current) => ({ ...current, ...changes }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    onSubmit({ ...draft, apiKey: effectiveKey });
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100vh-2rem)] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{mode === 'create' ? 'Add tournament entrant' : 'Edit tournament entrant'}</DialogTitle>
          <DialogDescription>
            Entrants are independent agent configurations. Credentials stay in memory for this session only.
          </DialogDescription>
        </DialogHeader>

        <form className="grid gap-2.5" onSubmit={handleSubmit}>
          <div className="grid gap-1">
            <Label htmlFor="entrant-label">Display label</Label>
            <Input
              id="entrant-label"
              value={draft.label}
              onChange={(event) => patch({ label: event.target.value })}
              placeholder="e.g. GPT-5.1 · high effort"
            />
          </div>

          <div className="grid gap-1">
            <Label htmlFor="entrant-model">Model</Label>
            <Input
              id="entrant-model"
              value={draft.model}
              onChange={(event) => patch({ model: event.target.value })}
              placeholder="gpt-5.1"
              spellCheck={false}
            />
          </div>

          <div className="grid gap-1">
            <Label htmlFor="entrant-base-url">API base URL</Label>
            <Input
              id="entrant-base-url"
              value={draft.baseUrl}
              onChange={(event) => patch({ baseUrl: event.target.value })}
              placeholder="https://api.openai.com/v1"
              spellCheck={false}
            />
          </div>

          <div className="grid gap-1">
            <Label htmlFor="entrant-api-key">API key</Label>
            <Input
              id="entrant-api-key"
              type="password"
              value={keyInput}
              onChange={(event) => {
                setKeyInput(event.target.value);
                if (event.target.value) setClearKey(false);
              }}
              placeholder={
                hasExistingKey && !clearKey ? 'Key is set · enter a new key to replace' : 'Session-only key'
              }
              autoComplete="off"
              spellCheck={false}
            />
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="font-mono text-micro leading-relaxed text-muted-foreground">
                Never displayed again and never persisted or exported.
              </span>
              {hasExistingKey ? (
                <button type="button" className="focus-ring font-mono text-micro uppercase tracking-wide text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                  onClick={() => {
                    setKeyInput('');
                    setClearKey((current) => !current);
                  }}
                >
                  {clearKey ? 'undo clear' : 'clear key'}
                </button>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="grid min-w-0 gap-1">
              <Label>Reasoning effort</Label>
              <Select
                value={draft.reasoningEffort}
                onValueChange={(value) => patch({ reasoningEffort: value as ReasoningEffort })}
              >
                <SelectTrigger aria-label="Reasoning effort">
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
              <Label htmlFor="entrant-max-attempts">Max attempts</Label>
              <Input
                id="entrant-max-attempts"
                type="number"
                min={1}
                max={20}
                value={draft.maxIllegalAttempts}
                onChange={(event) => patch({ maxIllegalAttempts: numberValue(event.target.value) ?? 1 })}
              />
            </div>

            <div className="grid min-w-0 gap-1">
              <Label htmlFor="entrant-max-output">Max output tokens</Label>
              <Input
                id="entrant-max-output"
                type="number"
                min={64}
                max={MAX_OUTPUT_TOKENS_LIMIT}
                value={draft.maxOutputTokens}
                onChange={(event) => patch({ maxOutputTokens: numberValue(event.target.value) ?? 0 })}
              />
            </div>

            <div className="grid min-w-0 gap-1">
              <Label htmlFor="entrant-timeout">Request timeout (ms)</Label>
              <Input
                id="entrant-timeout"
                type="number"
                min={MIN_REQUEST_TIMEOUT_MS}
                max={MAX_REQUEST_TIMEOUT_MS}
                step={1000}
                value={draft.requestTimeoutMs}
                onChange={(event) => patch({ requestTimeoutMs: numberValue(event.target.value) ?? 0 })}
              />
              <p className="text-micro leading-snug text-muted-foreground">
                Minimum and default 600000 (10 minutes); up to 3600000 (60 minutes).
              </p>
            </div>

            <ContextWindowField
              idPrefix="entrant"
              value={draft.contextWindowTokens}
              onChange={(contextWindowTokens) => patch({ contextWindowTokens })}
            />

            <div className="grid min-w-0 gap-1">
              <Label htmlFor="entrant-max-retries">Request retries</Label>
              <Input
                id="entrant-max-retries"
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

            <RetryOptionsField idPrefix="entrant" value={draft} onChange={patch} />

            <CacheOptionsField idPrefix="entrant" value={draft} onChange={patch} />

            <div className="grid min-w-0 gap-1">
              <Label htmlFor="entrant-temperature">Temperature</Label>
              <Input
                id="entrant-temperature"
                type="number"
                min={0}
                max={2}
                step={0.1}
                value={draft.temperature ?? ''}
                placeholder="Provider default"
                onChange={(event) => patch({ temperature: numberValue(event.target.value) })}
              />
            </div>
          </div>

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
                  <Label htmlFor={`entrant-${field}`} className="truncate">
                    {label}
                  </Label>
                  <Input
                    id={`entrant-${field}`}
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
          </details>

          {errors.length ? (
            <Alert className="px-2 py-1.5 font-mono">
              {errors.map((message) => (
                <div key={message}>· {message}</div>
              ))}
            </Alert>
          ) : null}

          {!effectiveKey ? (
            <p className="font-mono text-micro leading-relaxed text-muted-foreground">
              No API key for this entrant. It can be saved, but the tournament will refuse to start.
            </p>
          ) : null}

          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={!canSubmit}>
              {mode === 'create' ? 'Add entrant' : 'Save changes'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
