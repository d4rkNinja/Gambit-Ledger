import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import type { AgentConfig } from '@/types';

/**
 * Per-agent retry toggles shared by the arena and tournament dialogs.
 * ON  = retry the turn as a fresh attempt (up to Max attempts) before forfeiting.
 * OFF = forfeit on the first such failure.
 */
export function RetryOptionsField({
  idPrefix,
  value,
  onChange,
}: {
  idPrefix: string;
  value: Pick<AgentConfig, 'retryOnApiError' | 'retryOnTimeout' | 'retryOnMaxTurns'>;
  onChange: (changes: Partial<Pick<AgentConfig, 'retryOnApiError' | 'retryOnTimeout' | 'retryOnMaxTurns'>>) => void;
}) {
  const rows: Array<{
    field: 'retryOnApiError' | 'retryOnTimeout' | 'retryOnMaxTurns';
    label: string;
    hint: string;
  }> = [
    {
      field: 'retryOnApiError',
      label: 'Retry on API / network errors',
      hint: 'Fresh attempt after a provider failure, instead of forfeiting.',
    },
    {
      field: 'retryOnTimeout',
      label: 'Retry on timeout',
      hint: 'Fresh attempt after a request timeout, instead of forfeiting.',
    },
    {
      field: 'retryOnMaxTurns',
      label: 'Retry when turn limit is exceeded',
      hint: 'Fresh attempt when the model loops past the turn budget.',
    },
  ];

  return (
    <div className="grid min-w-0 gap-2">
      <span className="font-mono text-micro uppercase tracking-[0.08em] text-muted-foreground">
        Turn retries
      </span>
      {rows.map((row) => {
        const checked = value[row.field] ?? true;
        const id = `${idPrefix}-${row.field}`;
        return (
          <div key={row.field} className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Label htmlFor={id}>{row.label}</Label>
              <p className="text-micro leading-snug text-muted-foreground">{row.hint}</p>
            </div>
            <Switch
              id={id}
              checked={checked}
              onCheckedChange={(next) => onChange({ [row.field]: next })}
              aria-label={row.label}
            />
          </div>
        );
      })}
    </div>
  );
}
