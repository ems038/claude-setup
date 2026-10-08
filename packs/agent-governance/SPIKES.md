# Spike results (2026-10-08, Claude Code 2.1.294)

Spike mod: throwaway (`agent.spawn`, `turn.step`, `tool.call` logger + hold), two
interactive sessions in `/tmp/spike` (plain, agent teams) and one headless run.

| # | Question | Result | Consequence |
|---|---|---|---|
| S1 | `tool.call` fires for subagent calls with `agentId`; `$.ui.ask` holds it | PASS — background subagent `implementer·T1` ran `echo SPIKE_HOLD`; the dialog held the call; "Deny" reached the agent as `<tool_use_error>Denied by spike</tool_use_error>` and it stopped | pause/deny design (Task 6.4) works as planned |
| S2 | `turn.step` carries `agentId` + `usage` for subagents / workflow agents | PASS for subagents and in-process teammates (`agentId: "atester-…"`, usage with `model`); and for workflow agents (headless re-test after S7: two `agent()` calls, each with its own `agentId` on `turn.step` and usage incl. cache write) | per-agent tokens from `turn.step` confirmed for all three kinds |
| S3 | `agent.spawn` fires for Agent tool / workflow `agent()`; `description` = label | PASS for Agent tool (`description: "implementer·T1"`) and teammates (`description: "tester·T3 demo"`, `subagentType: general-purpose`, resolved model `claude-opus-5-5[1m]`) and workflow `agent()` (`description` = `opts.label`, e.g. `explorer·T2`; `subagentType: workflow-subagent` when no `agentType` is given) | team-lead must set the description to exactly `<role>·<task>` (the parser rejects `tester·T3 demo`); teammates default to the 1M-context model — calibration checks the resolved model and context |
| S4 | Mods load with existing plugins | PASS — 2.1.294 (`claude-code@latest` cask; stable cask was 2.1.286), spike mod loaded next to all installed plugins; `claude plugin validate` warns "gating hook without .catch" | governor gets fail-open `.catch` handlers (plan Task 5.4) |
| S5 | Task tool inputs and team hook payloads | Task tools are OFF by default on Opus 5.5 / Sonnet 5.5 (docs: tools-reference "Task tool availability"); with `CLAUDE_CODE_ENABLE_TODO_TOOLS=1`: `TaskCreate {subject, description}`, `TaskUpdate {taskId: "1", status: "completed"}`. TeammateIdle payload: `agent_id, agent_type, teammate_name, team_name` (+ base fields). TaskCreated/TaskCompleted did not fire: the team lead had no Task tools and coordinated by messages | progress band, per-agent steps, TEAM shared task list and task gate hooks need `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` (decision D2) |
| S6 | Remotion license | Free for individuals, for-profit organizations with up to 3 employees, non-profits, and evaluation; otherwise a Company License (remotion-dev/remotion LICENSE.md) | recorded in UPSTREAM.md |
| S7 | Dynamic workflows available? | Initially NO (off on this subscription account); Matej turned them on in `/config` → Workflow tool present, size guideline `small` | `/phase-run` usable; workflow agents are governed like subagents (S2, S3) |
| W1 | phase-run fixture (`fixtures/hello`, headless, opus roster) | PASS — implementer·T1 (TDD, 5 turns, 91k tokens, max ctx 19k), spec-reviewer·T1 (2 turns, 25k), code-reviewer·P1 gate (4 turns, 74k), orchestrator 3 turns 139k; total 329k; tests 2/2; agents did not commit. Workflow agent transcripts live in `<session>/subagents/workflows/<run>/agent-*.jsonl` (+ `journal.jsonl`). security-guidance ran one headless review on Stop (24k) | baseline for calibration; usage report must glob recursively |

## Decisions (Matej, 2026-10-08)

- D1: Dynamic workflows turned on in `/config`.
- D2: `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` set user-wide in `~/.claude/settings.json` (env).
