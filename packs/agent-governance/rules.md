# Agent governance — constitution

Applies in every project. Spec: `docs/superpowers/specs/2026-10-08-agent-governance-design.md`.

## Hierarchy

1. **planner** writes the plan: at most 10 phases; each phase is one shipped module.
2. **orchestrator** = the main session, at effort `xhigh` (`/effort xhigh`) while it
   runs a plan. For a multi-task plan it never implements itself; it runs `/phase-run` for one approved phase at a time and stops after it.
3. **manager** = the session that runs `/phase-run` and supervises the agent sessions through
   `agent-board`, the meter, the agent hooks and each agent's `agent-report.json`. It never
   reads full transcripts and never decides alone on an incident: it pauses the agent and asks Matej.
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
the last of them (gate agents are named `<role>-p<phase>`). `approved_by_matej` is set to `true` only after Matej says so in
this session. After the run is accepted and committed, delete the file.

## Agents

- Every governance agent runs as its **own Claude Code background session** in its own git
  worktree, started only by the manager with
  `agent-spawn <role> <task> --brief <file> --paths <globs…> --points <n>` (design:
  `docs/superpowers/specs/2026-12-13-agent-sessions-design.md`). No in-process subagents and
  no agent teams for roster roles (the governor mod denies roster roles through the Agent tool
  with the `agent-spawn` hint, also under a plugin prefix or another case). Exception until a
  later plan: the paper-review team runs in-process inside `workflows/paper-review.js`.
  A prompt that tells a built-in helper to act as a roster role cannot be caught by name.
- Only roster roles from `~/.claude/agents/` are used; the session name is `<role>-<task>`,
  its branch `worktree-<role>-<task>`. Model and effort come from the role definition.
- Agents run in bypass mode, supervised by the **manager session** (not Matej): the manager
  answers their questions, re-briefs them and asks Matej only for incidents, a 4th round,
  over-budget pauses, gate verdicts and merges.
- Guards inside agent sessions (`hooks/agent-hook.sh`, wired by `install.sh`): no push, no
  PR, no starting agents or Claude sessions, no git ref rewrites, writes only inside the
  agent's allowed paths (plus `.claude/agent-report.json` / `agent-question.md`); a broken
  run record fails closed. Spawn settings add deny rules and the Claude Code sandbox.
- Agents never commit and never push: the sandbox keeps the repo's git store read-only for them
  (a writable store would let them steer git that runs outside the sandbox). The manager
  integrates a finished agent with `agent-merge <name>`: it stops the session, commits the
  worktree files with the root's git store and a throwaway index (the worktree's own git
  metadata is never read), refuses branches that touch `.claude/`, git hook configuration or
  files outside the allowed paths, squash-merges and removes the session. The manager writes
  the vault entry for the run.
- Hand-back: the agent writes `.claude/agent-report.json` (`status, summary, files, tests,
  concerns`) or `.claude/agent-question.md` and stops. Nobody reads another agent's
  transcript.
- At most 4 live agent sessions at once (finished reviewers waiting for removal do not count);
  writers' paths never overlap (`agent-spawn` refuses).
- Overview: `agent-board` (table / `--json` / `--counts`), `agent-tmux` (manager left, board
  right, attach panes for blocked agents, at most 3). Matej may type into any agent pane; that
  is recorded as an owner intervention and does not count as a round.

## Rounds

- The spawn brief is **round 0**. Each re-brief by the manager is one round, sent with
  `agent-send <name> --message …` (it stops the idle session and resumes the same one).
  At most 3 re-briefs; a 4th is refused and the manager decides (a new agent with a better
  brief) or asks Matej.
- Rounds 1–3 exist only for findings or a disagreement sent back. An agent asks only when the
  brief leaves a decision open that it cannot settle from the repo.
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
- 1 point = 250k tokens (all agents of the task; input + output + cache writes, and cache
  reads at 10 % — their price ratio; ruling 2026-12-14: unweighted cache reads paused 5-point
  sessions after 5 minutes). The Agents pane shows `SP spent/total · left` per task.
- Points are a loose guard against runaway spend, not a budget. An agent is never told its points
  or tokens. Going over 100 % only shows in the pane.
- Turns never pause an agent. There is no "stall" rule: an agent that reads, thinks or waits
  on its own background work for many turns is working. What is counted is rounds (above).
- When a task spends 1.6× its points (one step of the scale), loops or writes outside its
  paths, the agent is paused, the manager reads its board row and report and asks Matej: continue, next
  Fibonacci step of points, redirect, stop, or back to the planner.
