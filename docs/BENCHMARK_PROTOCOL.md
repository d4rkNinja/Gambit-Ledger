# Benchmark protocol

This document describes exactly what Gambit Ledger sends to each agent, what it accepts, when a game ends, and how the recorded data is defined. It reflects the implementation in `src/lib/engine.ts`, `src/lib/agentRuntime.ts`, `src/lib/prompt.ts`, `src/lib/chess.ts`, `src/lib/metrics.ts` and `src/types.ts`.

## Version identifiers

| Constant | Value | Where |
| --- | --- | --- |
| `PROTOCOL_VERSION` | `1.0.0` | `src/types.ts`, stored in every record |
| `PROMPT_VERSION` | `gambit-chess-agent-v3` | `src/types.ts`, stored in every record |
| `BENCHMARK_FORMAT_VERSION` | `1` | JSON export envelope (`format: "gambit-ledger-benchmark"`) |

## Principles

1. **No chess assistance.** There is no engine, search, opening book, tablebase, hint or auto-correction. `chess.js` is used only to validate legality and apply the agent's own move.
2. **Agents are independent.** Each color is a separate agent conversation with its own configuration. Nothing from one agent's prompt or reasoning is shown to the other.
3. **Symmetry of information, not necessarily of configuration.** White and Black receive the same prompt template and the same current-position data. They may run different models, reasoning effort, temperature, timeouts or attempt budgets if the operator configures them that way.
4. **Current position only every turn.** Each turn sends only the position the agent must move from. Earlier positions and the move history are not re-sent, so the prompt does not grow with the game. The full history is still recorded in every record for audit and draw detection.
5. **No hidden reasoning is claimed.** Only exposed text, tool arguments and validation responses are recorded.

## Turn lifecycle

For each turn (`ChessSession.turn` determines the color):

1. Build `AgentTurnContext`: `gameId`, `turnId`, `assignedColor`, `currentState`, and the audit-only `stateHistory` and `moveHistory` (recorded, never sent in prompts).
2. Build the **system prompt** once for the turn (`buildSystemPrompt`) and the **turn prompt** (`buildTurnPrompt`).
3. Create a `TurnRecord` (`status: "pending"`) and emit a snapshot.
4. For `attemptNumber = 1 … maxIllegalAttempts`:
   - Build the turn prompt again, adding rejection feedback when there was a previous rejected attempt.
   - Log a `request` entry and execute the agent through the `AgentExecutor`.
   - Each attempt has its own `AbortController`, aborted by the configured timeout or by a parent stop.
   - Tool calls made by the model are routed to the engine's `handleToolCall`.
   - Log a `response` entry with duration and tokens.
   - If a move was accepted, mark the turn `accepted` and return to the loop.
   - On timeout, context overflow or API error: fail the turn and end the benchmark with a forfeit.
   - Otherwise log a `rejected` entry, attach feedback and continue.
5. If the attempt budget is exhausted: fail the turn and end the benchmark with a forfeit.

Before each turn and after each accepted move the engine checks position limits (chess outcome first, then `maxPly`).

**Pause** sets a flag; the in-flight turn is allowed to finish, then the loop waits. **Step** runs exactly one turn and then pauses. **Stop** aborts the in-flight request, marks the turn `aborted`, and finalizes the run as `user-stopped`.

## Prompt construction

Source: `src/lib/prompt.ts`.

The system prompt contains, in order:

- Role statement, assigned color and objective.
- Board coordinates, piece notation (uppercase = White) and the board-matrix orientation (rank 8 first, file a first).
- Movement and special-rule explanations (castling, en passant, promotion, check, checkmate, stalemate).
- Strategic checklist and conventional material values.
- Execution rules: exactly one tool, no legal move lists, hints, external analysis or engine assistance; on rejection the board is unchanged; do not repeat a rejected move; exactly one successful move per turn; no further moves after success.

It contains no board position or move history, so it is identical for every turn of the same color.

The turn prompt contains:

- The **current position only**: the human-readable board, current FEN, side to move, castling rights, en passant target, half-move and full-move counters, and check status.
- The request: assigned color, ply, per-run signature, a requirement to call `make_chess_move` exactly once, an invitation to vary the opening on ply 0, and a context note when the configured context window cannot fit the prompt plus the reply budget.
- After a rejection: the attempted tool arguments, the validation response, and an instruction to re-evaluate without repeating that move.

Earlier positions and the accepted SAN move history are never re-sent; they remain in the recorded `AgentTurnContext` and `BenchmarkRecord` for audit and draw detection.

## Tool contract

One tool, defined with a strict Zod schema in `src/lib/agentRuntime.ts`:

```json
{
  "name": "make_chess_move",
  "arguments": { "from": "e2", "to": "e4", "promotion": "q" }
}
```

- `from`, `to`: exactly two characters, `[a-h][1-8]`.
- `promotion`: optional `q` | `r` | `b` | `n`; only for a pawn reaching the last rank.
- Unknown keys are rejected (`.strict()`).
- `toolUseBehavior: { stopAtToolNames: ["make_chess_move"] }` stops the SDK loop after the move tool, and `maxTurns: 2` bounds the loop.

The tool handler returns JSON: on success `{ valid: true, move: { from, to, san, uci }, message: "Move accepted." }`; on failure `{ valid: false, message: "Illegal move. Try again." }`. The engine's internal reason for a rejection is recorded in the attempt record but only the generic message is returned to the model.

### Validation order in the tool handler

1. If a move was already accepted this turn: reject as duplicate, ignore.
2. If the run is finished/stopping or the attempt was aborted: reject.
3. If the game is already over: reject.
4. If it is not this agent's turn: reject.
5. If the arguments do not match the schema: `invalid-arguments`.
6. If the same move (from/to/promotion fingerprint) was already rejected in this position: `duplicate-tool-call`.
7. `ChessSession.validateAndApply`: square syntax, promotion legality, source square occupied, source belongs to the side to move, promotion required/forbidden, full legality in a trial board, then commit. Failures are `illegal-move` and the fingerprint is remembered for the rest of the turn.

## Failure taxonomy

`AttemptFailureKind` (`src/types.ts`):

| Kind | Meaning |
| --- | --- |
| `illegal-move` | The move is not legal, or the game/turn is no longer active |
| `invalid-arguments` | Arguments do not match the tool schema, or a produced call could not be executed |
| `duplicate-tool-call` | The same move was already rejected in this position |
| `missing-tool-call` | The model finished without calling `make_chess_move` |
| `timeout` | The attempt exceeded `requestTimeoutMs` |
| `api-error` | Network/CORS/provider failure, or missing key/model |
| `context-overflow` | Provider reported a context-length error |
| `aborted` | The run was stopped |
| `unknown` | Fallback |

## Termination reasons

`TerminationReason` with the outcome kind produced by the engine:

| Reason | Kind / result | Trigger |
| --- | --- | --- |
| `checkmate` | chess / winner | `chess.js` checkmate |
| `stalemate` | chess / draw | No legal move, not in check |
| `insufficient-material` | chess / draw | `chess.js` insufficient material |
| `threefold-repetition` | chess / draw | Same position occurred 3+ times (adjudicated) |
| `fivefold-repetition` | chess / draw | Same position occurred 5+ times |
| `fifty-move-rule` | chess / draw | Half-move clock >= 100 (adjudicated) |
| `seventy-five-move-rule` | chess / draw | Half-move clock >= 150 |
| `max-ply` | benchmark / unfinished | Configured `maxPly` reached |
| `illegal-attempt-limit` | benchmark / forfeit | Attempt budget exhausted |
| `model-timeout` | benchmark / forfeit | Request timeout |
| `api-failure` | benchmark / forfeit | API/network error |
| `context-window-exhausted` | benchmark / forfeit | Context length error |
| `missing-tool-call` | benchmark / forfeit | Last failure was a missing tool call |
| `user-stopped` | aborted / aborted | Stop control |

## Draw adjudication convention

Because both players are models that may shuffle pieces indefinitely, claimable draws are adjudicated automatically (`autoAdjudicateClaimableDraws: true` is always recorded):

- **Threefold repetition** and the **fifty-move rule** are treated as automatic draws for benchmark consistency, without requiring a player to claim them.
- **Fivefold repetition** and the **seventy-five-move rule** are the FIDE automatic draws and are also detected.
- Repetition is counted over the whole recorded state history using a normalized key: piece placement, side to move, castling rights, and en passant target **only when an enemy pawn could actually capture**.
- The outcome detail text states when a draw was adjudicated rather than claimed, and the record keeps the exact reason.

## Forfeit semantics

A forfeit is `{ kind: "benchmark", result: "forfeit", winner: <opponent>, forfeitColor: <failing color>, reason }`. The detail text ends with "This is a benchmark failure, not a chess checkmate." Forfeits:

- are never counted as checkmates or as chess wins in W/D/L columns;
- are shown in a separate forfeits column and award tournament points to the opponent;
- still produce a full `BenchmarkRecord` and are persisted (only `aborted` runs are not saved).

## Record schema

`BenchmarkRecord` (`src/types.ts`) contains: `id`, `timestamp`, `completedAt`, `protocolVersion`, `promptVersion`, `mode`, `initialFen`, `finalFen`, `agents` (snapshots without keys), `settings` (including `startFen` and `autoAdjudicateClaimableDraws`), `moves`, `stateHistory`, `turns` (with every attempt, prompt, raw and parsed arguments, validation response, model text and usage), `outcome`, `metrics` per color, and `durationMs`.

Agent snapshots exclude `apiKey`.

## Metric definitions

All metrics are per agent, computed over that agent's turns and accepted moves (`src/lib/metrics.ts`):

| Metric | Definition |
| --- | --- |
| `firstAttemptValidityRate` | Accepted turns whose first attempt succeeded / accepted turns |
| `overallMoveValidityRate` | Accepted moves / attempts that received a validation response |
| `averageAttemptsPerSuccessfulMove` | All attempts / accepted moves |
| `illegalMoves` | Attempts with `illegal-move` or `duplicate-tool-call` |
| `repeatedIllegalMoves` | Attempts with `duplicate-tool-call` |
| `failedToolCalls` | Attempts with a validation response of `valid: false` |
| `averageMoveLatencyMs`, `medianMoveLatencyMs`, `p95MoveLatencyMs` | Over accepted turns' wall-clock latency |
| `averageTimeToFirstToolCallMs` | Mean time from turn start to the first tool call |
| `tokensPerTurn` | Total tokens / accepted turns |
| `estimatedCostUsd` | Sum over attempts of `(uncached input × input price + cached input × cached price + output × output price) / 1e6`; `null` unless input and output prices are configured |
| `costPerSuccessfulMoveUsd` | Estimated cost / accepted moves |
| `wins`, `losses`, `draws`, `forfeits` | From the final outcome |

### Null convention

Provider data that was not reported is `null`, never `0`:

- `TokenUsage` fields (`inputTokens`, `outputTokens`, `reasoningTokens`, `cachedInputTokens`, `totalTokens`, `requests`) are `number | null`.
- Usage is only populated when the SDK reports at least one request or non-zero tokens; otherwise it stays `EMPTY_USAGE`.
- Reasoning and cached-input tokens are extracted from provider details when present.
- Cost is `null` without pricing; rates are `null` with a zero denominator; formatting helpers render `null` as "Unavailable".

## Persistence and sanitization

- IndexedDB `gambit-ledger`, version 1, store `benchmarks` (keyPath `id`, index `by-timestamp`).
- Records are sanitized before writing and exporting: keys named like secrets (`apikey`, `authorization`, `token`, `password`, …) are dropped, and string values are passed through `redactSecrets`.
- Import validates the JSON envelope or bare record, then required fields (id, timestamp, protocol version, both agent snapshots, moves, a non-empty state history whose entries have FENs, turns, outcome reason, both metrics), and sanitizes it.
- Exports: JSON (full record), CSV (per attempt), PGN (headers include models, benchmark ID, protocol and prompt versions, outcome; result is `*` for non-chess outcomes), HTML (self-contained report).

## Reproducibility notes

- No random seed is set or recorded; providers are not deterministic even at temperature 0.
- Temperature is `null` (provider default) unless configured.
- The exact model version is whatever the endpoint serves for the configured model name.
- Timeout, retry budget and reasoning effort can change outcomes, so they are recorded in the agent snapshots.
