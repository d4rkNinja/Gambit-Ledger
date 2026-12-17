import { AgentConfigCard } from '@/components/arena/AgentConfigCard';
import { BenchmarkControls } from '@/components/arena/BenchmarkControls';
import { BenchmarkSettingsPanel } from '@/components/arena/BenchmarkSettingsPanel';
import { ChessArenaPanel } from '@/components/arena/ChessArenaPanel';
import { ExecutionLogPanel } from '@/components/arena/ExecutionLogPanel';
import { MoveListPanel } from '@/components/arena/MoveListPanel';

export function ArenaView() {
  return (
    <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[280px_minmax(0,1fr)_340px] xl:grid-cols-[300px_minmax(0,1fr)_380px]">
      {/* Left rail: agents, transport, moves, then settings below the moves. Sticks and scrolls independently on desktop. */}
      <div className="thin-scroll order-3 flex flex-col gap-2.5 lg:sticky lg:top-[68px] lg:order-1 lg:max-h-[calc(100dvh-80px)] lg:overflow-y-auto lg:pr-1">
        <AgentConfigCard color="white" />
        <AgentConfigCard color="black" />
        <BenchmarkControls />
        <MoveListPanel />
        <BenchmarkSettingsPanel />
      </div>

      {/* Board first on stacked layouts, center column on desktop. */}
      <div className="order-1 min-w-0 lg:order-2">
        <ChessArenaPanel />
      </div>

      {/* Log rail: sticky full-height column on desktop, fixed-height panel under the board on smaller screens. */}
      <div className="order-2 h-[560px] min-w-0 lg:sticky lg:top-[68px] lg:order-3 lg:h-[calc(100dvh-80px)]">
        <ExecutionLogPanel />
      </div>
    </div>
  );
}
