# Gambit Ledger

A frontend-only chess reasoning benchmark in which two independent LLM agents play a full game of chess against each other. Each agent receives only the current position every turn and must submit its move through a single tool call. Nothing else chooses moves for it.

There is **no chess engine, no search, no opening book, no tablebase, no move hints and no auto-correction**. The only chess logic in the app validates whether a submitted move is legal and applies it (`chess.js`). If an agent submits an illegal move, the board does not change; it is told why and may try again until its attempt budget runs out.

The app is also the harness: it records every prompt, attempt, tool call, validation response, latency and token count, computes per-agent metrics, persists completed runs to IndexedDB, exports them, and runs round-robin tournaments.

**Live demo:** https://d4rkninja.github.io/Gambit-Ledger/ — open it, add your own API key in Configure (keys stay in this tab's memory only), and run a match.

## Stack

| Layer | Technology |
| --- | --- |
| UI | React 19, TypeScript 5.9, Tailwind CSS 4 (`@tailwindcss/vite`) |
| Build / dev server | Vite 7 |
| State | Zustand 5 |
| Chess rules and board rendering | `chess.js` 1.4, `react-chessboard` 5 |
| Agent runtime | `@openai/agents` 0.23.2 over the official `openai` JS client 6 |
| Persistence | IndexedDB via `idb` 8 |
| Charts | Recharts 3 |
| UI primitives | Radix UI, `lucide-react`, `class-variance-authority` |
| Schema validation | `zod` 4 |

There is no backend and no server-side component. Everything, including the model calls, runs in the browser tab.

### How model calls work

- `@openai/agents` (through `@openai/agents-core`) ships browser shims (`node_modules/@openai/agents-core/dist/shims/shims-browser.*`); the app relies on them and disables the SDK's tracing with `setTracingDisabled(true)` in `src/lib/agentRuntime.ts`.
- The model is wrapped in `OpenAIChatCompletionsModel`, so any endpoint that speaks the **OpenAI Chat Completions** API can be used by changing the base URL.
- The `openai` client is constructed with `dangerouslyAllowBrowser: true`, `maxRetries: 0` and the configured request timeout. The API key is supplied by the user at runtime and kept in memory.

## Getting started

Requirements:

- Node.js `^20.19.0` or `>=22.12.0` (declared in `package.json` and required by Vite 7).
- A modern browser with `fetch` and IndexedDB (Chromium, Firefox or Safari).
- An API key for an OpenAI Chat Completions-compatible endpoint. Keys are entered in the UI and are never read from environment variables or files.

```bash
npm install
npm run dev      # Vite dev server, http://localhost:5173
```

| Script | Command | Purpose |
| --- | --- | --- |
| `npm run dev` | `vite` | Development server with HMR |
| `npm run build` | `tsc -b && vite build` | Type-check the project and produce `dist/` |
| `npm run preview` | `vite preview` | Serve the production build |
| `npm test` | `vitest run` | Run the Vitest suite once |
| `npm run test:watch` | `vitest` | Watch mode |

## Running a benchmark

Open the **Arena** tab, configure White and Black, choose benchmark settings, then press **Start match**.

### Modes

| Mode | Behaviour |
| --- | --- |
| Single match | One game between the White and Black configurations. |
| Self-play | One game in which the **White** configuration plays both colors; the Black card shows "Mirrors White in self-play". |
| Head-to-head series | The current White and Black configurations are used as tournament entrants, with alternating colors and `gamesPerMatchup` games per pairing. |
| Round-robin tournament | Uses the tournament roster (the Arena configurations are copied into it when starting from the Tournament tab's roster setup). |
| Custom position | One game continuing from a supplied FEN. Any mode can also start from a custom FEN. |

### Benchmark settings

- **Initial FEN** – validated with `chess.js`; presets are provided in `src/lib/constants.ts` (standard start, Italian four knights, quiet middlegame, queen endgame, back-rank tactic).
- **Max plies** – hard cap (default 200), terminated as `max-ply`.
- **Games per pairing** – used by the series and tournament modes (default 2).

### Per-agent configuration

Each color has its own card (`src/components/arena/AgentConfigCard.tsx`):

| Setting | Values / default |
| --- | --- |
| Display label | Free text |
| Model | Any model name the endpoint serves (default `gpt-5.1`) |
| API base URL | Default `https://api.openai.com/v1` |
| API key | Session-only, held in memory (password field) |
| Reasoning effort | `provider-default`, `none`, `minimal`, `low`, `medium`, `high`, `xhigh` |
| Max output tokens | 64–200,000 (default 4096) |
| Request timeout | 1,000–600,000 ms (default 120,000) |
| Max attempts | 1–20 per turn (default 5) |
| Temperature | 0–2, or blank for the provider default |
| Pricing (optional) | Input, output and cached-input USD per 1M tokens |

A **Test connection** action probes `GET {baseUrl}/models` with the entered key and reports HTTP status, without starting a game.

The reasoning effort, timeout, attempts, temperature and pricing fields apply to each color independently. In self-play the White configuration is cloned for both colors.

## Benchmark protocol (summary)

Full details: [docs/BENCHMARK_PROTOCOL.md](docs/BENCHMARK_PROTOCOL.md).

- Every turn sends the agent **only the current position** (board, FEN, side to move, castling rights, en passant target, move counters, check status). Earlier positions and the move history are not re-sent, so the prompt does not grow with the game. The complete history is still recorded in every benchmark record for audit and draw detection.
- The agent has exactly **one tool**, `make_chess_move({ from, to, promotion? })`, with a strict schema. It cannot request legal move lists, hints or engine analysis, and the prompt says so.
- Rejected attempts are retried with explicit feedback up to `maxIllegalAttempts`. A move already rejected in the same position is rejected as a duplicate without re-checking the board.
- A turn ends on an accepted move, a terminal failure, or the user stopping the run.
- Claimable **threefold repetition** and **fifty-move** draws are auto-adjudicated as draws for benchmark consistency; fivefold repetition and the seventy-five-move rule are also detected. The record keeps the exact reason.
- A **forfeit** (timeout, API failure, context exhaustion, attempt limit, repeated missing tool call) is recorded as a benchmark outcome, **not as a checkmate**. The opponent is credited as the winner and the forfeiting color is recorded separately.

### Controls

- **Start / Resume / Pause / Step / Stop / Restart**
- **Pause** lets the in-flight turn finish and then holds the loop before the next turn.
- **Step** runs exactly one turn and pauses.
- **Stop** aborts the in-flight request and ends the run as `user-stopped`.
- **Swap** exchanges the White and Black configurations.

## Metrics

Per-agent metrics are computed in `src/lib/metrics.ts` and shown in Analytics, the Inspector, exports and the tournament leaderboard:

- Move validity: first-attempt validity rate, overall move validity, attempts per successful move, illegal/repeated-illegal moves, failed tool calls.
- Timing: average time to first tool call, average/median/P95 move latency, longest turn, total execution time.
- Usage: input, output, reasoning and cached-input tokens, tokens per turn, estimated cost and cost per successful move (only when pricing is configured).
- Chess activity: captures, checks, castling, promotions, en passant.
- Results: wins, losses, draws, forfeits.

**Unavailable data is `null`, never zero.** `TokenUsage` fields are nullable, rates return `null` for a zero denominator, and cost is `null` unless both input and output prices are set. The UI renders these as "Unavailable". A provider that reports no usage therefore produces no tokens or cost, not a zero.

## Persistence and exports

- Completed (non-aborted) benchmarks are saved to IndexedDB database `gambit-ledger`, object store `benchmarks`, indexed by timestamp (`src/lib/persistence.ts`).
- The **History** tab lists stored runs and supports **import JSON**, **replay** (board, move list and per-turn inspection in the Arena), **compare two runs** side by side, and **export**.
- On export and before storage, records pass `sanitizeBenchmarkRecord`, which drops secret-looking keys and redacts key patterns.

| Format | Contents |
| --- | --- |
| JSON | `gambit-ledger-benchmark` envelope (format version 1) with the full `BenchmarkRecord` |
| CSV | One row per attempt: identifiers, model, ply, turn status, move, attempt metadata, tokens, estimated attempt cost |
| PGN | Standard PGN with benchmark headers (models, protocol/prompt version, benchmark ID, outcome, FEN when the game did not start from the initial position) |
| HTML | Self-contained human-readable report: outcome, protocol, configuration, metrics, moves, turn telemetry and PGN |

## Tournaments

`src/lib/tournament.ts` builds a round-robin schedule over every entrant pair (`gamesPerMatchup` games each, colors alternating by game index) and accumulates a leaderboard:

- Chess win = 1 point, draw = 0.5, loss = 0.
- A forfeit win awards 1 point; a forfeit loss awards 0 and increments the separate **F** (forfeits) column.
- W/D/L count chess results only; forfeits are tracked separately (`forfeits`, `forfeitWins`).
- Ranking order: points, then win rate, move validity, average latency, tokens per accepted move, total cost.

There is deliberately **no composite "intelligence score"**: the leaderboard reports independent columns.

## Security and credentials

- API keys live only in the Zustand store's memory for the tab. They are **not** written to localStorage, sessionStorage, IndexedDB or exports.
- No remote tracing or telemetry is enabled (`setTracingDisabled(true)`).
- Exported and persisted records are sanitized; error messages and log details pass through `redactSecrets` (`sk-…`, `Bearer …`, `api_key=…`, query-string tokens).
- **Credential exposure warning:** any key typed into a browser page is visible to that page's JavaScript, the browser, its extensions and the network between the browser and the provider. Use scoped, low-limit test keys, never production secrets. The UI shows this warning next to the key field.

## Limitations

- **CORS.** Requests go directly from the browser to the provider. Endpoints that do not allow browser origins fail with a network error; the error message says so. Some providers cannot be used without a proxy, and this project intentionally has no backend.
- **Provider tool-calling compatibility.** The agent must support OpenAI-style tool/function calling with the strict schema used here. Models or endpoints that do not will repeatedly fail (missing tool call, invalid arguments) and eventually forfeit.
- **Token and cost data depend on the provider.** Missing usage stays `null`; cost is only estimated from the prices the user enters.
- **No chain-of-thought claims.** Only exposed message text, tool arguments and validation results are recorded and displayed. Private model reasoning is not available and is not represented.
- **Benchmark outcomes are not chess outcomes.** Forfeits are labelled as benchmark failures; W/D/L and forfeit columns are kept apart.
- **Browser storage.** History is per browser profile and per origin; clearing site data deletes it. Import/export is the way to move runs.

## Project layout

```
index.html                 App shell (Gambit Ledger)
vite.config.ts             React + Tailwind plugins, "@" -> src alias, Vitest (jsdom) config
src/
  main.tsx                 React root
  App.tsx                  Header, tab routing, footer
  types.ts                 Domain types, protocol/prompt/format versions
  index.css                Tailwind theme and base styles
  lib/
    chess.ts               ChessSession: legality validation, move records, repetition, outcome detection, PGN
    engine.ts              BenchmarkEngine: turn loop, attempts, tool handling, termination, record building
    agentRuntime.ts        OpenAIAgentExecutor (Agents SDK + OpenAI client), connection probe
    prompt.ts              System prompt, turn prompt, rejection feedback
    metrics.ts             Usage normalization and per-agent metrics
    persistence.ts         IndexedDB storage, import validation, sanitization
    export.ts              JSON / CSV / PGN / HTML exports
    tournament.ts          Round-robin schedule and leaderboard
    agents.ts              Defaults and validation for agent configs
    constants.ts           FEN presets, reasoning efforts, mode labels
    utils.ts               Formatting, statistics helpers, secret redaction, downloads
  store/benchmarkStore.ts  Zustand store: configs, run control, history, tournament orchestration
  components/
    Header.tsx             Branding, tab navigation, run status
    arena/                 Agent cards, settings, controls, board panel, execution log
    analytics/             Charts and run summary
    inspector/             Per-turn prompt/attempt/usage inspection
    history/               Stored runs, import, replay, compare, export
    tournament/            Roster editor, schedule, leaderboard and entrant dialog
    ui/, common/           Radix-based primitives and small shared components
```

### Testing status

`npm test` runs 181 deterministic Vitest tests across 12 files covering chess rules, the benchmark engine with a scripted fake executor, the agent runtime and provider adapters, agents, metrics, prompts, IndexedDB persistence, exports, replay video and tournament aggregation. `npx tsc -p tsconfig.app.json --noEmit` and `npm run build` pass.

The app was also exercised in a real browser against a local OpenAI Chat Completions-compatible mock: two independent agent turns (White and Black), single-step pause, exact prompt inspection, live analytics, illegal-attempt exhaustion, automatic record persistence and a two-game round-robin tournament all completed end to end. No production API key was used.
