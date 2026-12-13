# Agent governance — constitution

Applies in every project. Spec: `docs/superpowers/specs/2026-10-08-agent-governance-design.md`.

## Hierarchy

1. **planner** writes the plan: at most 10 phases; each phase is one shipped module.
2. **orchestrator** = the main session, at effort `xhigh` (`/effort xhigh`) while it
   runs a plan. For a multi-task plan it never implements itself; it runs `/phase-run` for one approved phase at a time and stops after it.
3. **manager** supervises agents (governor mod + manager model on triggers). It never
   reads full transcripts and never decides alone: every incident pauses the agent
   and asks Matej.
4. **Matej** approves each phase header (budgets, gate) and accepts each phase.

## Run scope

- A run covers one phase by default: `/phase-run` for that phase, its gate, Matej
  accepts, one commit.
- When Matej says to implement several or all phases, one run covers them: every task
  still goes through implement → spec review → capped fixes, but there is only
  one gate at the end of the run (simplifier → review panel → verify over the whole
  run diff), then Matej accepts and the orchestrator makes one commit per run.
- Matej may replace the gate with his own testing method: `gate` and `verify_cmd` in
  the header are his to set.

## Gate

- Default `gate`: verify (`verify_cmd`, output shown) + simplifier + ONE fresh-context code-reviewer.
- Add security-reviewer only when the run touches auth, secrets, hooks, CI, migrations
  or data deletion; add design-reviewer for UI work. test-analyst and failure-hunter
  are opt-in, never default.
- Do not instruct agents to double-check or re-verify their own work with another agent;
  acceptance criteria are executable commands written in the plan before
  implementation; the gate runs once per run, at its end.

## Phase header

Before a run starts, the orchestrator writes the approved header to
`.superpowers/runs/current-phase.json` (fields: plan, phase, name, tasks,
budget_tokens, role_budgets, fix_rounds_max, gate, allowed_paths, verify_cmd,
approved_by_matej; optional phases, task_titles). For a multi-phase run, `tasks`
lists the tasks of all its phases, `phases` lists the phase numbers and `phase` is
the last of them (gate agents are named `<role>·P<phase>`). `approved_by_matej` is set to `true` only after Matej says so in
this session. After the run is accepted and committed, delete the file.

## Agents

- Only roster roles from `~/.claude/agents/` are dispatched, named `<role>·<task>`
  (`implementer·T17`, `code-reviewer·P4`).
- Model and effort come from the role definition; never override them in a spawn.
- Agents edit with the Edit/Write tools, not shell heredocs, and keep tool output
  short (pipe long output through `tail`/`grep`).
- Agents never commit. There is one commit per run, made by the orchestrator after
  Matej accepts the gate, with a vault update.
- No agent reads another agent's transcript.
- Every agent ends its final message with the line `AGENT DONE – ready to close`,
  written only when it has no background work left running. With background work still
  running it says what runs and that it reports again. On `AGENT DONE` the orchestrator
  reads the report and stops the agent with `TaskStop` at once; after every wave
  `ListAgents` shows no finished agent still registered.

## Rounds

- A round is one hand-back: the agent leaves its own session to report to, or ask, the
  manager or another agent. Every agent gets at most 3 rounds and is told so in its brief.
- Round 1 does the whole job from the brief. Rounds 2 and 3 exist only for findings or a
  disagreement sent back to it. An agent asks only when the brief leaves a decision open
  that it cannot settle from the repo.
- After round 3 the agent is closed and the manager decides: accept, a new agent with a
  better brief, or ask Matej.
- Turns are never limited (no turn cap in roles or spawns). Rounds and story points are
  the only bounds.
- Hand-backs carry a brief or a report (≤ 3k tokens) and file paths, never a transcript.

## Required tooling

- `/phase-run` only runs when `/plugin` lists the `agent-governor` mod as active;
  without it, stop and tell Matej (definitions and the workflow alone do not pause
  runaway agents).

## Loops

- `ralph-loop` runs only when Matej types `/ralph-loop` himself, scoped to one task,
  with `--max-iterations`.
- Fix rounds per task: at most `fix_rounds_max` (default 3), then escalate to Matej.

## Karpathy principles

Source: forrestchang/andrej-karpathy-skills (CLAUDE.md, MIT).

1. **Think Before Coding** — state assumptions; if several interpretations exist,
   present them; if something is unclear, stop and ask.
2. **Simplicity First** — minimum code that solves the problem; no speculative
   features, abstractions or configurability.
3. **Surgical Changes** — touch only what the task needs; match existing style; every
   changed line traces to the request.
4. **Goal-Driven Execution** — turn tasks into verifiable goals and loop until
   verified. Amendment: the loop is
   bounded by rounds (≤ 3 per agent) and the story-point budget; when a bound is
   reached, stop and report.

## Story points

- The planner gives every task story points on the Fibonacci scale (0, 1, 2, 3, 5, 8,
  13, 21, 34) in the header (`story_points: {"17": 3}`); Matej approves them with the
  header. A task above 13 points should be split.
- 1 point = 250k tokens (all agents of the task, cache reads included; calibrated on
  real runs). The Agents pane shows `SP spent/total · left` per task.
- Points are a loose guard against runaway spend, not a budget. An agent is never told its points
  or tokens. Going over 100 % only shows in the pane.
- Turns never pause an agent. There is no "stall" rule: an agent that reads, thinks or waits
  on its own background work for many turns is working. What is counted is rounds (above).
- When a task spends 1.6× its points (one step of the scale), loops or writes outside its
  paths, the agent is paused, the manager reads a ≤ 3k-token packet and asks Matej: continue, next
  Fibonacci step of points, redirect, stop, or back to the planner.
