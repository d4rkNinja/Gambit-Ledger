import { ShieldAlert } from 'lucide-react';
import { useMemo } from 'react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { validateFen } from '@/lib/chess';
import { FEN_PRESETS, MODE_DESCRIPTIONS, MODE_LABELS } from '@/lib/constants';
import { cn } from '@/lib/utils';
import { useBenchmarkStore } from '@/store/benchmarkStore';
import type { BenchmarkMode } from '@/types';

function numeric(value: string, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function BenchmarkSettingsPanel() {
  const settings = useBenchmarkStore((state) => state.settings);
  const updateSettings = useBenchmarkStore((state) => state.updateSettings);
  const fenCheck = useMemo(() => validateFen(settings.startFen), [settings.startFen]);
  const seriesMode = settings.mode === 'head-to-head' || settings.mode === 'tournament';

  return (
    <div className="border border-border bg-card">
      <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
        <span className="micro-label text-foreground">Benchmark settings</span>
        <Badge variant="outline">v1.0</Badge>
      </div>
      <div className="grid gap-2.5 p-3">
        <div className="grid gap-1.5">
          <Label>Mode</Label>
          <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Benchmark mode">
            {(Object.keys(MODE_LABELS) as BenchmarkMode[]).map((mode) => {
              const selected = settings.mode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => updateSettings({ mode })}
                  className={cn(
                    'focus-ring border px-2 py-1.5 text-left text-caption font-medium tracking-tight transition-colors duration-[var(--duration-micro)] ease-settle',
                    selected
                      ? 'border-foreground bg-foreground text-background hover:bg-primary-hover'
                      : 'border-border bg-transparent text-foreground hover:bg-accent',
                  )}
                >
                  {MODE_LABELS[mode]}
                </button>
              );
            })}
          </div>
          <p className="text-micro leading-relaxed text-muted-foreground">{MODE_DESCRIPTIONS[settings.mode]}</p>
        </div>

        <div className="grid gap-1">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="starting-fen">Initial FEN</Label>
            <Badge variant={fenCheck.valid ? 'outline' : 'destructive'}>
              {fenCheck.valid ? 'valid' : 'invalid'}
            </Badge>
          </div>
          <Textarea
            id="starting-fen"
            value={settings.startFen}
            onChange={(event) => updateSettings({ startFen: event.target.value })}
            rows={3}
            spellCheck={false}
            className="resize-y text-micro"
            aria-invalid={!fenCheck.valid}
          />
          <Select onValueChange={(value) => updateSettings({ startFen: value })}>
            <SelectTrigger aria-label="Load a FEN preset">
              <SelectValue placeholder="Load a preset position" />
            </SelectTrigger>
            <SelectContent>
              {FEN_PRESETS.map((preset) => (
                <SelectItem key={preset.id} value={preset.fen}>
                  {preset.label} · {preset.kind}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-micro leading-relaxed text-muted-foreground">
            {fenCheck.valid ? FEN_PRESETS.find((preset) => preset.fen === settings.startFen)?.note ?? 'Custom position. Both agents continue from this position.' : fenCheck.message}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="grid min-w-0 gap-1">
            <Label htmlFor="max-ply">Max plies</Label>
            <Input
              id="max-ply"
              type="number"
              min={4}
              max={1000}
              value={settings.maxPly}
              onChange={(event) => updateSettings({ maxPly: numeric(event.target.value, 200) })}
            />
          </div>
          <div className="grid min-w-0 gap-1">
            <Label htmlFor="games-per-matchup">Games / pairing</Label>
            <Input
              id="games-per-matchup"
              type="number"
              min={1}
              max={20}
              disabled={!seriesMode}
              value={settings.gamesPerMatchup}
              onChange={(event) => updateSettings({ gamesPerMatchup: numeric(event.target.value, 1) })}
            />
          </div>
        </div>

        <div className="border-t border-border pt-2 text-micro leading-relaxed text-muted-foreground">
          Claimable threefold-repetition and fifty-move draws are auto-adjudicated for benchmark consistency. Fivefold repetition and the seventy-five-move rule are also recognized.
        </div>

        <div className="border border-border px-2 py-2">
          <span className="micro-label text-foreground">Protocol</span>
          <ul className="mt-1.5 grid gap-0.5 font-mono text-micro text-muted-foreground">
            <li>fresh agent context every turn</li>
            <li>1 tool: make_chess_move</li>
            <li>no engine · no book · no hints</li>
          </ul>
        </div>

        <div className="flex items-start gap-2 border border-warning/40 bg-warning-soft px-2 py-2 text-warning">
          <ShieldAlert className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
          <p className="text-micro leading-relaxed">
            API keys stay in this tab's memory only — never saved to IndexedDB or exports. Use scoped test keys, not production secrets.
          </p>
        </div>
      </div>
    </div>
  );
}
