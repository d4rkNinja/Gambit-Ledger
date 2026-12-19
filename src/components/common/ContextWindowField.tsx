import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CONTEXT_WINDOW_PRESETS, MAX_CONTEXT_WINDOW_TOKENS } from '@/lib/agents';
import { formatTokenCount } from '@/lib/utils';

/**
 * Context-window picker shared by the arena and tournament config dialogs:
 * unset (unknown / no fitting), a preset up to 4M, or a custom token count.
 */
export function ContextWindowField({
  idPrefix,
  value,
  onChange,
}: {
  idPrefix: string;
  value: number | null | undefined;
  onChange: (value: number | null) => void;
}) {
  const presetValues = new Set<number>(CONTEXT_WINDOW_PRESETS.map((preset) => preset.tokens));
  const isPreset = value != null && presetValues.has(value);
  const selectValue = value == null ? 'unset' : isPreset ? String(value) : 'custom';

  return (
    <div className="grid min-w-0 gap-1">
      <Label htmlFor={`${idPrefix}-context-window`}>Context window</Label>
      <Select
        value={selectValue}
        onValueChange={(next) => {
          if (next === 'unset') onChange(null);
          else if (next === 'custom') onChange(value ?? 128_000);
          else onChange(Number(next));
        }}
      >
        <SelectTrigger id={`${idPrefix}-context-window`}>
          <SelectValue placeholder="Unknown window" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="unset">Unknown (no fitting)</SelectItem>
          {CONTEXT_WINDOW_PRESETS.map((preset) => (
            <SelectItem key={preset.tokens} value={String(preset.tokens)}>
              {preset.label} tokens
            </SelectItem>
          ))}
          <SelectItem value="custom">Custom…</SelectItem>
        </SelectContent>
      </Select>
      {selectValue === 'custom' ? (
        <Input
          id={`${idPrefix}-context-window-custom`}
          type="number"
          min={1000}
          max={MAX_CONTEXT_WINDOW_TOKENS}
          step={1000}
          value={value ?? ''}
          placeholder="e.g. 4000000"
          onChange={(event) => {
            const parsed = Number(event.target.value);
            onChange(event.target.value.trim() === '' || !Number.isFinite(parsed) ? null : parsed);
          }}
        />
      ) : null}
      <p className="text-micro leading-snug text-muted-foreground">
        {value != null
          ? `${formatTokenCount(value)} tokens. Warns when the prompt plus max output cannot fit.`
          : 'Models like savant offer up to 4M. Blank skips the prompt-budget warning.'}
      </p>
    </div>
  );
}
