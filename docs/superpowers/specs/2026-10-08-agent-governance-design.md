# Agent Governance — design spec

Date: 2026-10-08 · Status: awaiting Matej's review · Pack: `packs/agent-governance/`

## 1. Problem

One SP3a session (aios, `89df1188`, 2026-10-05 → 10-06, ~26 h unattended) consumed a
whole weekly plan limit. Measured from local transcripts:

| Source | Tokens | Share |
|---|---|---|
| 50 subagents (SDD implement → review → re-review, phase gates) | 886 M | ~83 % |
| Main orchestrator (304 turns) | 181 M | ~17 % |
| `security-guidance` headless reviews (~90 runs, one per micro-commit/stop) | ~25 M | ~2 % |

97 % were cache reads: agents re-sent huge contexts every turn. Root causes:

1. Subagent contexts grew to 586k–893k tokens (1M window, no cap). Six agents with
   210–272 turns burned ~500 M (Task 16: 147 M, Task 12: 106 M, Task 14: 104 M).
2. File edits through Bash heredocs (257 Bash vs 6 Write in one agent) — every output
   stayed in context. One agent repeated the same command 53×.
3. Review overhead per task and per phase (review, re-review, simplifier, opus review,
   fix wave, re-review), up to 5 fix rounds; a commit after every task and fix.
4. Generic `general-purpose` agents: no `maxTurns`, no tool scoping, no budget, no
   supervisor. Nothing paused a runaway agent; nobody was asked.

## 2. Goals, non-goals, success criteria

Goals:
- A hierarchy with clear authority: **planner** plans → **orchestrator** executes the
  plan → **manager** supervises agents against the plan → **Matej** decides.
- Named role agents with a precise brief, own rules, own model, own limits.
- Hard limits enforced by Claude Code mechanisms, not by prompt discipline alone.
- Live overview: phases, tasks, which agent does what, turns, tokens, incidents.
- User-wide availability via claude-setup (all projects).

Non-goals:
- Installing large agent collections wholesale (ECC, wshobson) — prompts are curated.
- Replacing superpowers as the methodology (spec → plan → TDD → verify stays).
- Organization/managed settings (single user).

Success criteria (measurable):
- No subagent exceeds its `maxTurns`; every agent is named `<role>·<task>`.
- Per-agent tokens visible live; at 70 % of a budget the manager evaluates, at 100 %
  new spawns are denied and the run pauses for Matej.
- Every manager incident pauses the agent and asks Matej with options.
- One commit per phase; a plan has at most 10 phases.
- First calibration phase (SP3a Phase 4) finishes with a per-agent token report and
  without any agent above 200k context.

## 3. Rulings from Matej (binding)

| # | Ruling |
|---|---|
| R1 | Commit unit = **run**: one phase (= shipped module) by default, or several/all phases when Matej says so — then one gate and one commit at the end of the whole run. Max **10 phases** per plan. Agents never commit. Matej may replace the gate with his own testing method. |
| R2 | Gates and budgets are **explicitly approved by Matej** per phase; no micro-level checks. |
| R3 | Model is set **per agent definition**; no global sonnet default; security work never on sonnet. Main session model stays `opus`. |
| R4 | Reviews run through **plugins/commands** (`/code-review`, `/security-review`, code-simplifier, superpowers verification). |
| R5 | `ralph-loop` runs **only when Matej invokes it explicitly**, scoped to one task, with `--max-iterations`. |
| R6 | Manager supervises **without carrying full context**; on an incident it **always pauses** the agent and returns to Matej with a problem description and options. |
| R7 | Setup lives in **claude-setup** (user-wide), with a **TEAM** folder for agent-team mode at **xhigh/max** effort. |
| R8 | Observability: hook-based dashboard (agents-observe) **feeding a mods pane**. |
| R9 | Design team built on **impeccable** plus the design plugins/skills/MCP already in use; motion agent picks its own stack (Remotion / HyperFrames / GSAP) per goal; web video must be compressed and lag-free. |
| R10 | Karpathy's four principles go into the user-wide CLAUDE.md. |
| R11 | Agent prompts are **curated copies** (official Anthropic plugins first, ECC / Compound Engineering as checklists) with our frontmatter. |

## 4. Architecture

```
claude-setup/
  .claude-plugin/marketplace.json      # claude-setup becomes a local marketplace
  packs/agent-governance/
    rules.md                           # constitution → distilled into ~/.claude/CLAUDE.md
    install.md                         # install/update steps (+ CC ≥ 2.1.287)
    agents/                            # → ~/.claude/agents/ (workflow mode, all efforts)
    workflows/phase-run.js             # → ~/.claude/workflows/ (orchestrator)
    TEAM/                              # agent-team mode (xhigh/max)
      README.md  lead.md  team-*.md  hooks/
    plugins/agent-governor/            # mod plugin: governor + manager watchdog + agent-board
    UPSTREAM.md                        # provenance + licenses of curated prompts
  profiles/power.md                    # + Karpathy principles, + commit policy
```

Authority layers, softest to hardest:

1. **Constitution** (`rules.md`, loaded via CLAUDE.md): the main session is the
   orchestrator; in multi-task plans it never implements itself, dispatches only roster
   agents, stops after every phase. Agents never commit.
2. **Workflow script** (`phase-run.js`): the plan lives in code — agents cannot add
   rounds or spawn extra agents. Fixed sequence and round caps.
3. **Agent definitions**: `model`, `maxTurns`, `effort`, `tools`/`disallowedTools`,
   `skills`, `mcpServers` per role.
4. **Governor mod** (hard enforcement): `agent.spawn` allow/deny + model override,
   `tool.call` guards (commit ban for agents, ralph guard, scope guard), watchdog
   triggers and pause, agent-board pane.

## 5. Role roster

Prompt bodies are copied from the listed source and rewritten: no "PROACTIVELY"/"MUST
BE USED" auto-delegation phrases, our output contract (status, files, one-line test
summary, concerns, max 15 lines), Edit tool for edits (no heredoc rewrites), commit ban.
`maxTurns` values are starting points, recalibrated after the first phase.

### Model policy (Matej, 2026-10-08 — supersedes the model column below)

opus for every role, effort at least `medium` (planner `xhigh`; orchestrator session `xhigh`; simplifier, code-reviewer,
security-reviewer `high`; implementer, spec-reviewer, fixer, test-analyst,
failure-hunter `medium`). sonnet `low` only for `explorer` (search) and `mechanic`
(new role: mechanical changes whose content is fully specified — translations,
renames, dictated rewrites). Source of truth: `src/roster.ts`.

### Engineering

| Role | Prompt source | Model | effort | maxTurns | Tools | Skills / MCP |
|---|---|---|---|---|---|---|
| `planner` | ECC `planner` + superpowers writing-plans | opus | high | 40 | Read, Grep, Glob | superpowers:writing-plans |
| `explorer` | official `feature-dev/code-explorer` | haiku | low | 15 | Read, Grep, Glob | — |
| `implementer` | superpowers implementer-prompt + ECC `tdd-guide` | sonnet | medium | 60 | Read, Edit, Write, Bash, Grep, Glob | superpowers:test-driven-development |
| `spec-reviewer` | superpowers task-reviewer-prompt | sonnet | medium | 25 | Read, Grep, Glob, Bash (tests/git read) | — |
| `fixer` | ECC `build-error-resolver` | sonnet | medium | 30 | Read, Edit, Bash, Grep | — |
| `simplifier` | official `code-simplifier` | sonnet | medium | 40 | Read, Edit, Grep, Glob, Bash | — |
| `code-reviewer` | official `pr-review-toolkit/code-reviewer` + ECC `typescript-reviewer`/`python-reviewer` checklists | opus | high | 30 | Read, Grep, Glob, Bash (read) | code-review |
| `security-reviewer` | ECC `security-reviewer` (OWASP) + built-in `/security-review` | opus | high | 30 | Read, Grep, Glob, Bash (read) | security-review |
| `test-analyst` | official `pr-test-analyzer` | sonnet | medium | 20 | Read, Grep, Glob | — |
| `failure-hunter` | official `silent-failure-hunter` | sonnet | medium | 20 | Read, Grep, Glob | — |
| `manager` | own (section 8) | opus | high | — (invoked via `$.model`, no tools) | none | — |

### Design & motion

| Role | Model | effort | maxTurns | Skills / MCP |
|---|---|---|---|---|
| `designer` | opus | high | 80 | impeccable (craft/audit/polish), ui-ux-pro-max (research), taste (only instead of impeccable), humanizer (copy); MCP `stitch`, `chrome-devtools`; frontend-stack registry, design manual tokens, Atomic Design |
| `motion-designer` | opus | high | 80 | design-motion-principles, Remotion skills, HyperFrames skills; MCP `chrome-devtools`, `elevenlabs` |
| `design-reviewer` | opus | high | 30 | `/impeccable audit` + `critique`, design-motion-principles audit mode |

MCP servers are scoped through each definition's `mcpServers`, so other agents never
load stitch or elevenlabs. "Design examples" MCP = `stitch`; further design MCPs are
added to `designer` on request.

## 6. Phase contract and budgets

The planner writes, and Matej approves, one header per phase in the plan (≤ 10 phases):

```yaml
phase: 4
name: Mesh core            # = one shipped module = one commit
tasks: [17, 18, 19, 20]
budget_tokens: 40M         # whole phase, all agents
role_budgets: {implementer: 6M, spec-reviewer: 1.5M, fixer: 2M}   # per task
fix_rounds_max: 2
gate: [simplifier, code-reviewer, security-reviewer, test-analyst, verify]
allowed_paths:             # per task, used by the scope guard
  17: [apps/shell/src/lib/core-state/**]
approved_by_matej: false   # orchestrator refuses to start until true
```

The orchestrator writes a machine-readable copy to
`.superpowers/runs/<plan>/phase-<n>.json`; the governor reads it.

Commit policy (replaces per-task commits): agents work uncommitted on the feature
branch; reviewers read `git diff <phase-base>`; after a passed gate Matej accepts and the
orchestrator makes **one** Conventional Commit for the phase (+ vault update). Work in
progress is protected by the branch and, for risky phases, a `git worktree`.

## 7. Orchestration modes

### 7.1 Workflow mode (default; effort low–high)

`phase-run.js` (dynamic workflow, saved command `/phase-run`, `args = {plan, phase}`):

1. Refuse unless the phase header has `approved_by_matej: true`.
2. For each task in dependency order: `implementer·T<n>` → `spec-reviewer·T<n>` →
   at most `fix_rounds_max` × (`fixer·T<n>` → scoped re-review). Still open after the
   last round → stop the run, report to Matej (no 5-round loop).
3. Gate: `simplifier·P<n>` → parallel panel `code-reviewer·P<n>`,
   `security-reviewer·P<n>`, `test-analyst·P<n>` → orchestrator runs verification
   (tests/build) → report → **STOP for Matej's acceptance** → single commit.
4. Results are JSON (`schema` on `agent()`); only summaries reach the main context.

Progress: `/workflows` (per-agent tokens, pause `p`, stop `x`) plus the agent-board.

### 7.2 TEAM mode (effort xhigh/max)

- Started explicitly with the alias `claude-team` =
  `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1 claude --effort xhigh --teammate-mode tmux`.
  Never enabled globally (when enabled, named subagents silently become teammates).
- `TEAM/lead.md`: the lead never implements; assigns tasks from the approved phase
  header; teammates are spawned from the roster definitions (`team-*.md` wrappers).
- Gate hooks in `TEAM/hooks/`: `TaskCreated` (task must exist in the phase header),
  `TaskCompleted` (requires the role's report contract + green tests for implementer
  tasks), `TeammateIdle` (idle teammate with an open task → feedback, max 1 nudge).
- Intended use: parallel review panels and cross-layer work, not sequential SDD.

## 8. Manager (supervisor)

Two layers so the manager itself never creeps:

**8.1 Watchdog (in the governor mod, deterministic, zero LLM tokens).** Tracks per agent:
turns, tokens (from agents-observe), context size, files written, recent commands.
Triggers:

| Trigger | Threshold |
|---|---|
| Turns | ≥ 70 % of `maxTurns` |
| Tokens | ≥ 70 % of role budget, or phase budget ≥ 80 % |
| Context | > 150k tokens |
| Scope | write outside the task's `allowed_paths` |
| Loop | same command (normalized) ≥ 4× |
| Stall | 8 turns without file progress or test change |
| Plan | spawn of a role/task not in the phase header (denied outright) |

**8.2 Manager evaluation (LLM, only on a trigger).** The mod builds an incident packet
(≤ 3k tokens) and calls `$.model.complete` with model `opus`:

```json
{
  "agent": "implementer·T17", "trigger": "loop",
  "brief": {"goal": "...", "allowed_paths": ["..."], "budget": "6M"},
  "metrics": {"turns": 41, "max_turns": 60, "tokens": "4.6M", "context": "162k",
              "files_written": ["..."], "out_of_scope": []},
  "last_tool_calls": ["Bash: bunx vitest run --project unit (x5)", "..."],
  "last_message_excerpt": "≤ 500 tokens"
}
```

Output schema: `{creep: bool, kind, evidence, recommendation}`. The manager never reads
full transcripts.

**8.3 Pause and decide.** On every trigger the mod holds the agent's next tool call and
opens a dialog for Matej: trigger, manager's diagnosis, evidence, and options:
1. continue
2. continue with budget +N (manager proposes N)
3. redirect — free-text instruction appended to the agent
4. stop and return partial result
5. stop and send the task back to the planner for re-planning

Every decision is logged to `.superpowers/runs/<plan>/incidents.jsonl`.

## 9. Governor mod (`plugins/agent-governor/`)

| Hook | Rule |
|---|---|
| `agent.spawn` | deny unless the role is in the roster and `<role>·<task>` is in the approved phase header; deny when the phase budget is exhausted; set `model` from the roster (defense in depth) |
| `tool.call` (Bash) | deny `git commit`/`git push` from subagents (orchestrator only, after acceptance) |
| `tool.call` (Edit/Write) | scope guard → watchdog `Scope` trigger |
| `tool.call` (Skill/command) | deny `ralph-loop` unless Matej typed `/ralph-loop` in this session's last prompt (`prompt.submit` sets a one-shot token); require `--max-iterations` |
| `tool.call` (any, subagent) | watchdog bookkeeping; hold while an incident dialog is open |
| `ui.render` `Pane` | agent-board (section 10) |
| `session.measure` | refresh budgets and the board |

Mods are not sandboxed; the plugin is validated with `claude plugin validate --strict`
and tested with `claude plugin test` before install.

## 10. Observability

- **Backbone:** `agents-observe` plugin (hooks across the session lifecycle → local
  server, SQLite → React dashboard with parent/subagent hierarchy, replay, token and cost
  stats). Docker required (already used by aios). disler's
  multi-agent-observability is a reference only (no token stats).
- **agent-board pane** (mods `Pane`, `placement: dock`, right side, ≥ 110 columns):
  - Phase header: name, budget used / total, gate state.
  - Task list: pending / running / paused / done, assigned agent.
  - Agent rows: `<role>·<task>`, model, turns / maxTurns, tokens / budget, context,
    state; colored by watchdog level.
  - Incident log: last 5 incidents with Matej's decision.
- Data: agent identity, turns and tokens from mod events (`agent.spawn`, `turn.step` usage) for subagents, teammates and workflow agents; agents-observe is the browser dashboard, linked from the pane. Task steps need `CLAUDE_CODE_ENABLE_TODO_TOOLS=1` (task tools are off by default on Opus 5.5 / Sonnet 5.5).
- The existing statusline stays; claude-hud is not needed.

## 11. Motion designer

**Stack decision (written as a short record before any code):**

| Goal | Stack |
|---|---|
| Interactive motion in a web page or app (micro-interactions, transitions, scroll) | GSAP (+ Lenis), CSS |
| Video: explainer, promo, release, social, data-driven or templated | Remotion |
| Video: quick one-off clip or prototype from HTML | HyperFrames |
| Video embedded in a web page or app (hero loop, background) | Remotion or HyperFrames → encode pipeline |
| 3D, shaders | Spline, Paper Shaders (registry) |

Simple vector motion is never rendered to video; it stays live GSAP/CSS.

**Web video encode pipeline (ffmpeg):** AV1 or VP9 WebM + H.264 MP4 fallback with
`-movflags +faststart`; no audio track for loops; ≤ 1080p desktop + 720p mobile variant
via `<source media>`; loops ≤ 6–10 s; size budget hero ≤ 1.5 MB desktop, ≤ 600 KB
mobile; AVIF/WebP poster; `muted playsinline loop preload="metadata"`; lazy load via
IntersectionObserver; pause off-screen; `prefers-reduced-motion` → poster only.
Verification: file sizes + chrome-devtools performance trace (60 fps, only
`transform`/`opacity` animated, no layout thrash).

**Workflow:** brief (goal, medium, duration, platform) → stack record → storyboard (beats
with ms timing and easing) → build → preview (Remotion Studio / HyperFrames preview /
browser) → audit (design-motion-principles + Apple checklist) → render + encode or perf
trace → handoff (files, sizes, poster).

**Apple HIG Motion checklist:** motion only with a purpose; motion optional (never the
sole carrier of information, minimized under Reduce Motion); realistic feedback that
follows gestures; brief and precise feedback; no added motion on frequent interactions;
cancelable — never make people wait; steady 30–60 fps; no motion at the edges of the
field of view and no sustained ~0.2 Hz oscillation; fade instead of flying a relocated
object.

## 12. User-wide CLAUDE.md changes

- Add Karpathy's four principles (Think Before Coding, Simplicity First, Surgical
  Changes, Goal-Driven Execution) to `profiles/power.md`, with one amendment: "loop until
  verified" is bounded by the agent's `maxTurns` and the phase budget.
- Definition of Done: implement (TDD) → phase gate (simplifier → review panel → verify)
  → Matej accepts → one commit + vault update → done. Replaces "commit → simplifier →
  review" per task.
- Constitution summary (section 4, layer 1) and commit policy (R1).
- Superpowers SDD stays the methodology; its per-task commit and 5-round loop are
  overridden by `phase-run.js`.
- `security-guidance` stays enabled; with phase commits it runs about once per phase.

## 13. Failure handling

| Failure | Behavior |
|---|---|
| agents-observe down | board shows mod-local counters (turns, context); token triggers off; banner warns |
| governor mod fails to load | layers 1–3 still apply; `/plugin` shows the mod missing; orchestrator refuses `/phase-run` without it |
| spawn denied | orchestrator gets the reason, stops, reports to Matej |
| agent hits `maxTurns` | partial result; manager evaluation; Matej decides (resume / re-plan / stop) |
| usage limit mid-run | workflow pauses (`autoContinueAtUsageLimit`), board shows reset time |
| hold not supported for subagent tool calls (spike S1 fails) | pause via `/workflows` stop of that agent + resume after decision |

## 14. Testing

- Governor: `claude plugin test` unit tests for every rule (spawn allow/deny, commit ban,
  ralph guard, each watchdog trigger, incident packet ≤ 3k tokens).
- Workflow: dry run on a one-task phase with a stub plan; verify caps and stop points.
- TEAM hooks: script tests with recorded hook payloads (exit 0 / exit 2).
- Calibration: SP3a Phase 4 as the first real run; record per-agent tokens and turns;
  adjust `maxTurns` and budgets in the roster.

## 15. Spikes (first plan phase)

| # | Question | Fallback |
|---|---|---|
| S1 | Does `tool.call` fire for subagent tool calls with an agent id, and can a hook hold it while a dialog is open? | pause via `/workflows` |
| S2 | Does agents-observe expose per-agent tokens over a local API? | parse subagent transcripts in the mod |
| S3 | Does `agent.spawn` expose agent type and name to match `<role>·<task>`? | enforce names in `phase-run.js` only |
| S4 | Is Claude Code ≥ 2.1.287 installed and do mods load next to existing plugins? | update first |
| S5 | Input shapes of TaskCreate / TaskUpdate / TodoWrite (`/plugin-types`) and the agent-team task file format | progress band reads the known fields defensively |

## 16. Rollout (implementation plan phases, ≤ 10)

1. Spikes S1–S4 + Claude Code update.
2. Constitution, Karpathy principles, commit policy, DoD update (profiles + CLAUDE.md).
3. Engineering roster definitions + `UPSTREAM.md`.
4. `phase-run.js` workflow.
5. Governor mod: spawn rules, commit ban, ralph guard, scope guard.
6. Manager: watchdog + incident packet + pause dialog.
7. Observability and UX mods: agents pane (reference design), task progress band, files pane, cache-tax, you-should-know, agents-observe, usage report.
8. Design & motion roster (designer, motion-designer, design-reviewer + skills install).
9. TEAM mode (alias, lead, hooks).
10. Calibration on SP3a Phase 4 + Definition of Done.

## 17. Provenance and licenses

Recorded per prompt in `UPSTREAM.md` (repo, commit, license): Anthropic official plugins
(`claude-plugins-official`), Everything Claude Code (MIT), superpowers, Compound
Engineering (checklists), forrestchang/andrej-karpathy-skills, HyperFrames (Apache 2.0),
Remotion skills (Remotion license: free for individuals and small companies).

## 18. UX mods (added 2026-10-08, Matej)

References: `packs/agent-governance/docs/references/files-pane.png`,
`packs/agent-governance/docs/references/agents-pane.jpg`.

| Mod | Source | Behavior |
|---|---|---|
| **cache-tax** | third-party, karanb192/cache-tax (MIT, threat model published) — installed as is | cold-send guard on (default `refuse` once with the estimated rewrite cost); keep-warm only on demand (`/keepwarm 90m`), never `/keepwarm always`, because every ping costs a cache read |
| **you-should-know** | built-in `cc-plugin-you-should-know@builtin` | enabled with `/plugin enable cc-plugin-you-should-know@builtin`; it runs a side agent, so calibration (Phase 10) measures its share in `/usage` and Matej decides whether it stays on |
| **Files pane** (`files`) | own, in agent-governor | right-side pane like the reference: "right now" card (Claude is reading/editing `<file>` in `<dir>`), git branch + dirty summary, legend (read / edited / not committed), find box, buttons (Refresh, Collapse all, Show sizes, Up a folder, Back to project, Hide hidden files), "Claude touched" list with Reading/Edited chips, file tree |
| **Task progress band** | own, in agent-governor | band above the prompt for a single (non-agent) task list: title, `Tasks n/m`, bar, percent; fed by the main loop's TaskCreate/TaskUpdate/TodoWrite calls; hidden when no task list exists |
| **Agents pane** (`agent-board`, redesigned) | own, in agent-governor | the reference layout for workflow and TEAM runs: header cards Cost ≈ / Tokens / Time; groups Running / Finished / Planned (planned = phase-header tasks not yet spawned, with "after …" dependencies); per agent: task title, weight label (light / medium / careful / heavy from effort), model · effort, step `x/y · current step` (from the agent's own task list), `ctx %`, tokens, ≈ cost, elapsed time, progress bar, role sprite; incident log and dashboard link at the bottom |

Cost is an estimate from per-model list prices × the usage that `turn.step` reports
(cache reads, cache writes, input, output priced separately). Prices live in one table
(`src/cost.ts`) filled from the `claude-api` skill's pricing reference at
implementation time.

UI structure inside the mod follows Atomic Design: `src/ui/atoms` (chip, bar, sprite,
stat card), `src/ui/molecules` (agent row, file row, legend), `src/ui/organisms` (agents
pane, files pane, progress band); render hooks only compose organisms with data from
pure models (`src/models/*`), which carry the tests.
