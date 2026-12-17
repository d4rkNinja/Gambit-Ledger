import { KeyRound, Settings2 } from 'lucide-react';
import { useState } from 'react';
import { AgentConfigDialog } from '@/components/arena/AgentConfigDialog';
import { AgentColorDot } from '@/components/common/AgentColorDot';
import { Button } from '@/components/ui/button';
import { cn, formatDuration, formatTokenCount, hostSummary } from '@/lib/utils';
import { useBenchmarkStore } from '@/store/benchmarkStore';
import type { AgentColor } from '@/types';

export function AgentConfigCard({ color }: { color: AgentColor }) {
  const agent = useBenchmarkStore((state) => state.agents[color]);
  const mode = useBenchmarkStore((state) => state.settings.mode);
  const [configOpen, setConfigOpen] = useState(false);
  const mirrored = mode === 'self-play' && color === 'black';
  const hasKey = Boolean(agent.apiKey);
  const host = hostSummary(agent.baseUrl);

  const metaParts = [
    agent.reasoningEffort,
    agent.requestTimeoutMs ? `timeout ${formatDuration(agent.requestTimeoutMs)}` : null,
    agent.contextWindowTokens != null
      ? `ctx ${formatTokenCount(agent.contextWindowTokens)}`
      : null,
    agent.maxRequestRetries != null ? `retries ${agent.maxRequestRetries}` : null,
  ].filter((part): part is string => Boolean(part));

  return (
    <>
      <div className={cn('border border-border bg-card px-3 py-2.5', mirrored && 'opacity-70')}>
        <div className="flex items-center gap-2">
          <AgentColorDot color={color} />

          <span className="min-w-0 flex-1">
            <span className="block truncate text-caption font-medium">{agent.label}</span>
            <span
              className="block truncate font-mono text-micro text-muted-foreground"
              title={mirrored ? undefined : `${agent.model || 'No model'}${host ? ` · ${host}` : ''}`}
            >
              {mirrored
                ? 'Mirrors White in self-play'
                : `${agent.model || 'No model'}${host ? ` · ${host}` : ''}`}
            </span>
            {!mirrored && metaParts.length ? (
              <span className="block truncate font-mono text-micro text-muted-foreground">
                {metaParts.join(' · ')}
              </span>
            ) : null}
          </span>

          <span
            className={cn(
              'flex shrink-0 items-center gap-1 font-mono text-micro',
              hasKey ? 'text-foreground' : 'text-muted-foreground',
            )}
            title={hasKey ? 'API key stored in this tab\'s memory' : 'No API key set'}
          >
            <KeyRound className={cn('size-3', hasKey && 'fill-current')} />
            <span className="sr-only">{hasKey ? 'key set' : 'no key'}</span>
          </span>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={mirrored}
            onClick={() => setConfigOpen(true)}
          >
            <Settings2 />
            Configure
          </Button>
        </div>
      </div>

      <AgentConfigDialog color={color} open={configOpen} onOpenChange={setConfigOpen} />
    </>
  );
}
