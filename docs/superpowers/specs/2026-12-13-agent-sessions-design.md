# Agent sessions — design (2026-12-13)

Status: decisions from the owner recorded 2026-12-13; awaiting approval of the whole document.

## Intent

Every governance agent runs as its **own native Claude Code session** (agent view: `claude --bg`),
not as an in-process subagent and not as an agent-teams teammate. tmux is the CLI window
manager: it shows the manager, a structured overview of all agent sessions and the sessions
that need attention. The governor mod shows the same overview inside the client, and the AI OS
(aios) reads the same feed. The governance rules stay: roster roles, ≤ 3 rounds per agent,
story-point budget (pause at 1.6×), no turn limits, one gate at the end of a run, commit on a
feature branch, the owner's acceptance = merge.

Why: the owner asked for the current standard ("every agent its own session") on 2026-12-13;
the 2026-12-05 research left the subagents-vs-sessions decision open, so everything still ran
as subagents in one session.

## Goals / non-goals / anti-goals

- Goals: one launcher for agent sessions; deterministic round counting; per-session spend
  against story points; tmux layout with a live overview and attention panes; governor pane
  from session state; the same feed for aios; works in every project.
- Non-goals: agent teams (`CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS`) and third-party managers
  (claude-squad, ccmanager, cmux); parsing transcript JSONL in product code.
- Anti-goals: an agent pushing or opening PRs; an agent writing outside its worktree; panes
  below 80×20; spend nobody sees; an agent that can spawn other agents.

## Spike results (2026-12-13, scratch repo, since deleted)

- `claude --bg --agent mechanic` loads the role (model Sonnet 5.5 from the role, permission
  mode `acceptEdits`).
- Without `--worktree` the native isolation guard rejects every edit until the session calls
  `EnterWorktree`; with `--bg --worktree <name>` edits land in `.claude/worktrees/<name>` on
  branch `worktree-<name>`.
- "Do not commit and do not push" in the brief held (1 sample; no commit, no push).
- Start context ≈ 20k tokens; a trivial task ≈ 88k tokens processed (mostly cache reads).
- `claude agents --json` lists interactive and background sessions with `name`, `kind`,
  `state` (working/blocked/done/…), `waitingFor`, `cwd`, `pid`, `sessionId`.
- Background sessions also start Remote Control (`/rc connecting…`) — open point.

## Approaches considered

- **A — agent view sessions (chosen by the owner).** Native, worktree per agent, sessions
  survive restarts, roles load fully. Research preview; governor must move from subagent hooks
  to session state.
- B — agent teams in tmux panes: rejected by the owner (experimental, no worktrees, no nesting,
  role skills not applied in panes, ~7× tokens, everything inherits bypass).
- C — teams for review panels only: rejected with B.

## Architecture

1. **Launcher `agent-spawn <role> <task> --brief <file> [--paths <glob>…]`** (claude-setup
   `scripts/`, bash + jq): runs
   `claude --bg --worktree <role>-<task> --name <role>-<task> --agent <role> "<brief>"`
   from the project root and appends a governance footer to the brief (allowed paths, ≤ 3
   rounds, never push, report format, how to hand back). Records `{task, role, session id,
   worktree, branch, story points}` in the run state `.superpowers/runs/current-phase.json`.
   Refuses when 4 agents already run or two writers' paths overlap. Only the manager (an
   interactive session or the owner) runs it; agents cannot (governor guard).
2. **Rounds — `agent-send <name> <message>`**: the only way the manager answers or re-briefs an
   agent (`SendMessage` under the hood). The spawn brief is round 0; each call increments the
   agent's round in the run state; a 4th re-brief is refused and the manager decides (new agent
   with a better brief) or asks the owner.
   Agents hand back with `SendMessage` to the manager (report or question ≤ 3k tokens).
3. **Spend — `agent-meter`**: per-session tokens from OpenTelemetry (`claude_code.token.usage`
   / `cost.usage`, `session.id`), received by a small local OTLP/HTTP receiver that writes
   `~/.claude/agent-meter/<session>.json`. 1 story point = 250k tokens (existing calibration);
   at 1.6× the meter marks the session `over-budget`, the manager pauses it (`claude stop`,
   resumable) and asks the owner. In aios the backend is the OTLP receiver instead.
4. **Overview — `agent-board`**: a refreshing table (name, role, state, waitingFor, rounds,
   SP spent/total, branch, last report line) from `claude agents --json --cwd <root>` + run
   state + meter. Same data as `--json` for scripts.
5. **tmux — `agent-tmux`**: one tmux session per project. Left ≥ 50 %: the manager `claude`.
   Right top: `agent-board`. Right bottom: up to 3 `claude attach <name>` panes for watching
   — opened when a session needs input or is blocked (Notification hook
   `agent_needs_input`, only when `$TMUX` is set) and closed when it is done; never smaller than
   80×20 (otherwise it stays a board row). Panes are full interactive sessions (`claude attach`): the owner can
   type a prompt to any agent at any time. Supervising is still the manager's job (it is
   notified and replies with `agent-send`). An owner prompt does not count as a round; a
   UserPromptSubmit hook in agent sessions records it in the run state as an owner intervention
   and notifies the manager, so the manager works from the current instruction.
   `status-right`: working/blocked/done counts.
6. **Governor mod**: its Agents pane reads `agent-board --json` (via `$.process.run`) instead
   of the subagent ledger; keeps SP and rounds columns; `AgentRow` for the manager's own
   in-process helpers if any remain.
7. **Integration**: an agent commits only to its own `worktree-<role>-<task>` branch, never
   pushes. The manager squash-merges finished branches into the run's feature branch after the
   gate (one writer per path set, so merges are conflict-free by construction), then
   `claude rm`. `vault-commit-guard` skips commits on `worktree-*` branches; the vault entry is
   written for the manager's integration commit.
8. **Gate as sessions**: verify runs as a command; simplifier and one code-reviewer run as
   sessions on the integrated feature branch; security-reviewer / design-reviewer only when the
   gate rules say so. Max 3 fix rounds.
9. **`/phase-run`**: becomes a manager skill (the Workflow tool can only run in-process
   subagents): read the approved header → spawn sessions per task with `agent-spawn` → wait on
   `agent-board --json` with Monitor → integrate → gate → commit → report.
10. **aios**: backend module `sessions` — poll `claude agents --json --all`, receive HTTP hooks
    (SessionStart, Notification, Stop, SessionEnd) and OTLP; API `/api/v0/agents`; shell
    agents panel. Same protocol for product agents (manager + named agents, short reports).

## Decided by the owner

- Approach A; tmux only displays and manages the CLI window; governance rules unchanged
  (rounds + story points, no turn limits, one gate per run, acceptance = merge).
- **Agents run in bypass permission mode**, like the owner. **The manager session supervises
  the agents, not the owner**: agent questions, blocks and over-budget pauses go to the
  manager; the owner is asked only by the manager (incident, 4th round, gate verdict, merge).
- **Agents commit to their own `worktree-<role>-<task>` branch and never push**; the manager
  squash-merges after the gate. `rules.md` and the governor commit guard change accordingly.
- **Rounds start at 0:** the spawn brief is round 0; each `agent-send` re-brief is +1; at
  most 3 re-briefs, then the manager decides or asks the owner.

## Builder's calls (not yet confirmed by the owner)

- **Guards inside agent sessions** come from plain user-level hooks, not the mod: the launcher
  writes `.claude/agent.json` (role, task, allowed paths, run id) into the agent's worktree, and
  a PreToolUse hook `agent-guard.sh` that finds it blocks `git push`, PR creation,
  `agent-spawn`/`claude --bg`, and writes outside the allowed paths. So paths are enforced and
  integration merges stay conflict-free; a conflict still stops the run and goes to the owner.
- The owner's own prompts in an attach pane do not count as rounds (the owner is above the
  rule); they are recorded as owner interventions and forwarded to the manager.
- **Per-task pipeline:** no per-task spec review (one gate per run, as agreed). Gate findings
  go to one fixer session on the integrated feature branch, ≤ 3 rounds.
- **Subagent engine retired** for governance roles: `phase-run.js`, the subagent ledger and
  watchdog are replaced; non-git projects must `git init` first (vault-doctor already reports
  it). The manager does quick lookups itself (Read/Grep).
- **Telemetry:** OTel on for all sessions via user settings `env`, exporting to `agent-meter`
  on localhost (silent when it is down); `agent-meter` forwards to aios when aios is
  configured, so the board, the pane and aios share one source.
- **Acceptance = merge** stays local: after the owner accepts, the orchestrator merges the
  feature branch into the default branch; pushing only on the owner's explicit instruction
  (existing rule).
- At most 4 concurrent agent sessions, 3 attention panes. Transcripts are never parsed.

## Open points for the plan (verified in phase 1)

- Remote Control in background sessions: disable or keep (one RC entry per agent session).
- Whether a background session can `SendMessage` to the interactive manager, and which
  environment and payload (name, session id) its hooks see.
- Whether the governor mod loads inside background sessions (its guards would then double the
  hook guards; harmless).

## Plan outline (≤ 10 phases, each a shipped module)

1. `agent-spawn` + governance footer + run state + `agent-send` rounds + guard rule for
   `worktree-*` branches.
2. `agent-meter` (OTLP receiver, SP states, pause at 1.6×).
3. `agent-board` + `agent-tmux` (layout, attention panes, status line).
4. Governor pane from session state.
5. `/phase-run` as a session-orchestrating manager skill, integration + gate as sessions.
6. Docs: rules.md, setup step, global CLAUDE.md, project template.
7. aios `sessions` module (backend feed + shell panel) — in the aios repo.
8. **Definition of Done:** acceptance commands per phase written first → TDD → gate at the end
   of the run (verify → simplifier → one code-reviewer; security-reviewer for the hooks and the
   launcher) → commit on the feature branch + vault log → the owner accepts = merge.
