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
- Model, effort and maxTurns come from the role definition; never override them in a
  spawn.
- Agents edit with the Edit/Write tools, not shell heredocs, and keep tool output
  short (pipe long output through `tail`/`grep`).
- Agents never commit. There is one commit per run, made by the orchestrator after
  Matej accepts the gate, with a vault update.
- No agent reads another agent's transcript.

## Required tooling

- `/phase-run` only runs when `/plugin` lists the `agent-governor` mod as active;
  without it, stop and tell Matej (definitions and the workflow alone do not pause
  runaway agents).

## Loops

- `ralph-loop` runs only when Matej types `/ralph-loop` himself, scoped to one task,
  with `--max-iterations`.
- Fix rounds per task: at most `fix_rounds_max` (default 2), then stop and report.

## Karpathy principles

Source: forrestchang/andrej-karpathy-skills (CLAUDE.md, MIT).

1. **Think Before Coding** — state assumptions; if several interpretations exist,
   present them; if something is unclear, stop and ask.
2. **Simplicity First** — minimum code that solves the problem; no speculative
   features, abstractions or configurability.
3. **Surgical Changes** — touch only what the task needs; match existing style; every
   changed line traces to the request.
4. **Goal-Driven Execution** — turn tasks into verifiable goals and loop until
   verified. Amendment: the loop is bounded by maxTurns and the phase budget; when a
   bound is reached, stop and report.

## Story points

- The planner gives every task story points on the Fibonacci scale (0, 1, 2, 3, 5, 8,
  13, 21, 34) in the header (`story_points: {"17": 3}`); Matej approves them with the
  header. A task above 13 points should be split.
- 1 point = 250k tokens (all agents of the task, cache reads included; calibrated on
  real runs). The Agents pane shows `SP spent/total · left` per task.
- When a task spends its points, loops, writes outside its paths or stalls, the agent
  is paused, the manager reads a ≤ 3k-token packet and asks Matej: continue, next
  Fibonacci step of points, redirect, stop, or back to the planner.
