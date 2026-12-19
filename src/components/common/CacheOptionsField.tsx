import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { AgentConfig } from '@/types';

type CacheValue = Pick<AgentConfig, 'providerPreset' | 'cacheMode'>;

/**
 * Provider preset + cache hint mode. Auto trusts exact known hostnames only;
 * hints can be omitted for troubleshooting (this may NOT disable a
 * provider-managed cache, which is why the option is labelled that way).
 */
export function CacheOptionsField({
  idPrefix,
  value,
  onChange,
}: {
  idPrefix: string;
  value: CacheValue;
  onChange: (changes: Partial<CacheValue>) => void;
}) {
  return (
    <div className="grid min-w-0 gap-1">
      <Label htmlFor={`${idPrefix}-cache-mode`}>Prompt caching</Label>
      <div className="grid grid-cols-2 gap-2">
        <Select
          value={value.providerPreset ?? 'auto'}
          onValueChange={(next) => onChange({ providerPreset: next as CacheValue['providerPreset'] })}
        >
          <SelectTrigger aria-label="Provider preset">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="auto">Provider: Auto</SelectItem>
            <SelectItem value="subq">Provider: SubQ</SelectItem>
            <SelectItem value="openai">Provider: OpenAI</SelectItem>
            <SelectItem value="custom">Provider: Custom</SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={value.cacheMode ?? 'auto'}
          onValueChange={(next) => onChange({ cacheMode: next as CacheValue['cacheMode'] })}
        >
          <SelectTrigger id={`${idPrefix}-cache-mode`} aria-label="Cache hint mode">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="auto">Hints: Auto</SelectItem>
            <SelectItem value="hint">Hints: Send</SelectItem>
            <SelectItem value="off">Hints: Omit</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <p className="text-micro leading-snug text-muted-foreground">
        Auto sends a cache hint only for verified endpoints (SubQ: x-session-id).
        Omitting hints may not disable provider-managed caching.
      </p>
    </div>
  );
}
