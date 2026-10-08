# Agent Governance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** User-wide agent governance for Claude Code: a planner → orchestrator → manager → Matej hierarchy with named, limited role agents, a governor mod that enforces rules and pauses runaway agents, and a live agent-board pane.

**Architecture:** A new pack `packs/agent-governance/` in claude-setup holds the constitution, role definitions (`~/.claude/agents/`), the `phase-run` dynamic workflow (orchestrator), a TEAM mode for agent teams, and the `agent-governor` mod plugin (claude-setup becomes a local marketplace). The mod counts turns and tokens per agent from `turn.step`, guards spawns and tool calls, asks a manager model only on triggers with a ≤ 3k-token incident packet, and pauses the agent until Matej decides.

**Tech Stack:** Claude Code ≥ 2.1.287 (mods, dynamic workflows, agent teams), TypeScript ES modules (mod; `claude plugin test`), plain JavaScript (workflow script), Bun (`bun test`, `bunx`), bash, ffmpeg, Python 3 (usage report).

**Spec:** `docs/superpowers/specs/2026-10-08-agent-governance-design.md`

## Global Constraints

- Claude Code version ≥ 2.1.287 (mods); verify with `claude --version` before Phase 2.
- All artifacts in English (code, docs, agent prompts, commit messages).
- JS/TS tooling via Bun (`bun test`, `bunx`); mod code is ES modules with no Node APIs (no `fs`, `require`, `process`).
- Commit unit = phase: exactly one Conventional Commit per phase of this plan, after the phase gate; stage only the files listed in that phase; never stage pre-existing unrelated changes in claude-setup (`CLAUDE.md`, `README.md`, `claude-setup.md`, `packs/design-frontend/rules.md`, `profiles/power.md` were dirty on 2026-10-08).
- Every commit has a vault update: one line on top of `~/vault/wiki/log.md` and the "hot" entry in `~/vault/wiki/hot.md`.
- Max 10 phases (this plan has 10).
- Agent names: `<role>·<task>` with U+00B7 MIDDLE DOT, task id `T<n>` (task) or `P<n>` (phase gate).
- Models per role exactly as `src/roster.ts` (model policy, spec §5): opus everywhere, effort ≥ medium; sonnet low only for `explorer` and `mechanic`.
- Test scope (Matej, 2026-10-08): automated tests only for enforcement code — governor guards, spawn rules, watchdog, manager, decisions/pause, task gate hook — plus one smoke mount test per pane. Skip the test steps for markdown, installer, UI atoms/boundaries, encoder and usage report; those are covered by the run gate (simplifier → review panel → verify).
- Watchdog thresholds: turns ≥ 70 % of maxTurns; agent tokens ≥ 70 % of role budget; phase tokens ≥ 80 % of phase budget; context > 150,000 tokens; same normalized command ≥ 4×; 8 turns without a file write.
- Incident packet ≤ 12,000 characters (~3k tokens).
- Mods rule (validator, 2026-10-08): `$` never crosses an import. Every `$.noun.event(...)` call lives in `hooks/register.ts` (or a function declared in that file); `src/*` modules stay pure and receive data or results, never `$` or `$.fs`/`$.ui`. Where a later task's code passes `$`, `$.fs` or a `$`-calling closure into a `src/*` function (`loadHeader`, `appendIncident`, `assess`, `refreshFiles`), move that function into `register.ts` and keep the pure part in `src`. Every gating hook (`agent.spawn`, `tool.call`, `command.run`, `prompt.submit`) ends with `.catch(failOpen)`.
- Phase header file: `.superpowers/runs/current-phase.json` in the project root; governor is passive when it is absent or `approved_by_matej` is not `true`.

## Review Focus

1. No active phase (ordinary work in any project) → governor must stay passive: no spawn denials, no model rewrites for unmanaged agents, no pane auto-open. Pinned in Task 5.4.
2. Agents without a `<role>·<task>` label (built-in Explore, ad-hoc spawns) → unmanaged: never denied outside a phase, model untouched. Pinned in Task 5.2 and 5.4.
3. Two agents trigger at the same moment → dialogs are serialized and neither held tool call is lost. Pinned in Task 6.3.
4. Manager model call fails or returns non-JSON → the agent is still paused and Matej is still asked, with the raw trigger. Pinned in Task 6.2.
5. Matej's own main loop runs `git commit` → must succeed; the commit ban applies to subagents only. Pinned in Task 5.4.

---

## Phase 1 — Spikes and Claude Code update

Throwaway spike mod lives in the scratchpad; only `SPIKES.md` is kept.

### Task 1.1: Update Claude Code and record spike results

**Files:**
- Create: `packs/agent-governance/SPIKES.md`
- Create (throwaway, not committed): `$SCRATCH/spike-mod/.claude-plugin/plugin.json`, `$SCRATCH/spike-mod/hooks/hooks.json`, `$SCRATCH/spike-mod/hooks/register.js`

**Interfaces:**
- Produces: `SPIKES.md` answers S1–S6 that later tasks rely on (S1 hold works for subagent tool calls; S2 `turn.step` carries `agentId` + usage for subagents and workflow agents; S3 `agent.spawn` fires for Agent tool and workflow agents and what `description` holds; S4 mods load; S5 TaskCreated/TaskCompleted/TeammateIdle payload field names; S6 Remotion license terms).

- [ ] **Step 1: Update Claude Code**

Run: `brew upgrade --cask claude-code && claude --version`
Expected: version ≥ 2.1.287.

- [ ] **Step 2: Write the spike mod**

`$SCRATCH/spike-mod/.claude-plugin/plugin.json`:
```json
{ "name": "spike-mod", "version": "0.0.1", "description": "Throwaway spike for agent governance" }
```
`$SCRATCH/spike-mod/hooks/hooks.json`:
```json
{
  "modules": ["./register.js"],
  "hooks": {
    "TaskCreated": [{ "hooks": [{ "type": "command", "command": "cat >> /tmp/spike-task-created.jsonl" }] }],
    "TaskCompleted": [{ "hooks": [{ "type": "command", "command": "cat >> /tmp/spike-task-completed.jsonl" }] }],
    "TeammateIdle": [{ "hooks": [{ "type": "command", "command": "cat >> /tmp/spike-teammate-idle.jsonl" }] }]
  }
}
```
`$SCRATCH/spike-mod/hooks/register.js`:
```javascript
const log = []
async function dump($) { await $.fs.write('/tmp/spike-mod.json', JSON.stringify(log, null, 1)) }

export function register(on) {
  on('agent.spawn', async ($, e, next) => {
    const r = await next(e)
    log.push({ ev: 'agent.spawn', description: e.description, subagentType: e.subagentType, model: r.model, agentId: r.agentId })
    await dump($)
    return r
  })
  on('turn.step', async function* ($, e, next) {
    const r = yield* next(e)
    log.push({ ev: 'turn.step', agentId: e.agentId ?? null, messageCount: e.messageCount, usage: r.usage })
    await dump($)
    return r
  })
  on('tool.call', async ($, e, next) => {
    if (e.agentId && e.tool === 'Bash' && String(e.command).includes('SPIKE_HOLD')) {
      const a = await $.ui.ask('Spike: hold subagent Bash call?', { header: 'Spike', options: ['Run', 'Deny'] })
      log.push({ ev: 'hold', agentId: e.agentId, answer: a })
      await dump($)
      if (a === 'Deny') return { deny: 'Denied by spike' }
    }
    return next(e)
  })
}
```

- [ ] **Step 3: Run the spike session**

Run: `cd /tmp && mkdir -p spike && cd spike && git init -q && claude --plugin-dir $SCRATCH/spike-mod`
In the session, type exactly:
1. `/plugin` → expect the line `1 mod active · spike-mod` (S4).
2. `Spawn a general-purpose subagent with description "implementer·T1" that runs the Bash command "echo SPIKE_HOLD" and reports.` → a dialog must appear (S1); answer `Deny`.
3. `use a workflow: run two agents in parallel, each runs "echo hi" with label "explorer·T2"` (S2/S3 for workflow agents).
4. Run `/plugin-types` and note the input fields it declares for `TaskCreate`, `TaskUpdate` and `TodoWrite`.
5. Exit. Then with agent teams: `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1 claude --plugin-dir $SCRATCH/spike-mod` → `Create a task "T3 demo" and spawn one teammate named tester to complete it.` (S5).

- [ ] **Step 4: Inspect results**

Run: `cat /tmp/spike-mod.json | head -80; head -c 1500 /tmp/spike-task-created.jsonl; head -c 1500 /tmp/spike-task-completed.jsonl; head -c 800 /tmp/spike-teammate-idle.jsonl`
Expected: `agent.spawn` rows with `description: "implementer·T1"` and an `agentId`; `turn.step` rows with that `agentId` and non-null `usage`; a `hold` row; turn.step rows for workflow agents (agentId present or not — record it).

- [ ] **Step 5: Check Remotion license**

Run: `curl -sL https://www.remotion.dev/docs/license | sed -e 's/<[^>]*>//g' | grep -iE "free|employees|company license" | head -10`
Record the exact free-use condition.

- [ ] **Step 6: Write `packs/agent-governance/SPIKES.md`**

```markdown
# Spike results (2026-10-08)

| # | Question | Result | Consequence |
|---|---|---|---|
| S1 | `tool.call` fires for subagent calls with `agentId`; `$.ui.ask` holds it | <PASS/FAIL + evidence line> | FAIL → pause via `/workflows` (`x` + relaunch) |
| S2 | `turn.step` carries `agentId` + `usage` for subagents / workflow agents | <PASS/FAIL per kind> | workflow agents without agentId are counted under `workflow` |
| S3 | `agent.spawn` fires for Agent tool / workflow `agent()`; `description` = label | <PASS/FAIL per kind> | FAIL for workflow → names enforced in phase-run.js only |
| S4 | Mods load with existing plugins | <version, mods line> | — |
| S5 | Task tool inputs (`/plugin-types`: TaskCreate, TaskUpdate, TodoWrite) and team hook payloads (declared: TaskCreated/TaskCompleted `task_id`, `task_subject`, `task_description?`, `teammate_name?`; TeammateIdle `teammate_name`, `team_name`) | <observed task tool fields> | used by the task reducer (Task 7.1) and TEAM/hooks (Task 9.2) |
| S6 | Remotion license | <exact condition> | recorded in UPSTREAM.md |
```
Fill each `<…>` with the observed value from Step 4/5 (this file must contain no `<` placeholders when saved).

- [ ] **Step 7: Adjust the spec if a spike failed**

If S1 or S3 failed, edit spec sections 13/15 with the chosen fallback. If all passed, edit spec section 10 bullet "Data:" to: `Data: agent identity, turns and tokens from mod events (agent.spawn, turn.step usage); agents-observe is the browser dashboard, linked from the pane.`

### Phase 1 gate

- [ ] Matej reviews `SPIKES.md` and accepts.
- [ ] Commit (only these paths):
```bash
cd ~/projects/claude-setup
git add packs/agent-governance/SPIKES.md docs/superpowers/specs/2026-10-08-agent-governance-design.md
git commit -m "docs(governance): spike results"
```
- [ ] Vault: add on top of `~/vault/wiki/log.md`: `- 2026-10-08 — agent governance phase 1: spikes S1–S6 recorded (claude-setup/packs/agent-governance/SPIKES.md)`.

---

## Phase 2 — Constitution, Karpathy principles, commit policy, DoD

### Task 2.1: Constitution and Karpathy principles

**Files:**
- Create: `packs/agent-governance/rules.md`
- Create: `packs/agent-governance/tests/rules.test.ts`
- Modify: `profiles/power.md` (append section "Agent governance")
- Modify: `~/.claude/CLAUDE.md` (replace section "Definition of Done — závazné pořadí" and add "Agent governance" + "Karpathy principles")

**Interfaces:**
- Produces: the constitution text that `TEAM/lead.md` (Task 9.1) and `install.md` (Task 4.2) reference by path `packs/agent-governance/rules.md`.

- [ ] **Step 0: Precondition — dirty files**

`profiles/power.md` has uncommitted edits from before this plan. Ask Matej: commit them first (his own commit) or include them in this phase's commit. Do not continue until answered.

- [ ] **Step 1: Write the failing test**

`packs/agent-governance/tests/rules.test.ts`:
```typescript
import { expect, test } from 'bun:test'

const rules = await Bun.file(new URL('../rules.md', import.meta.url)).text()

test('constitution covers the binding rulings', () => {
  for (const needle of [
    'Agents never commit',
    'one commit per phase',
    'at most 10 phases',
    'approved_by_matej',
    '.superpowers/runs/current-phase.json',
    '/phase-run',
    'ralph-loop',
    '<role>·<task>',
    'Think Before Coding',
    'Simplicity First',
    'Surgical Changes',
    'Goal-Driven Execution',
    'bounded by maxTurns and the phase budget',
  ]) expect(rules).toContain(needle)
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `cd ~/projects/claude-setup && bun test packs/agent-governance/tests/rules.test.ts`
Expected: FAIL (`rules.md` not found).

- [ ] **Step 3: Write `packs/agent-governance/rules.md`**

```markdown
# Agent governance — constitution

Applies in every project. Spec: `docs/superpowers/specs/2026-10-08-agent-governance-design.md`.

## Hierarchy

1. **planner** writes the plan: at most 10 phases; each phase is one shipped module.
2. **orchestrator** = the main session. For a multi-task plan it never implements
   itself; it runs `/phase-run` for one approved phase at a time and stops after it.
3. **manager** supervises agents (governor mod + manager model on triggers). It never
   reads full transcripts and never decides alone: every incident pauses the agent
   and asks Matej.
4. **Matej** approves each phase header (budgets, gate) and accepts each phase.

## Phase header

Before a phase runs, the orchestrator writes the approved header to
`.superpowers/runs/current-phase.json` (fields: plan, phase, name, tasks,
budget_tokens, role_budgets, fix_rounds_max, gate, allowed_paths, verify_cmd,
approved_by_matej). `approved_by_matej` is set to `true` only after Matej says so in
this session. After the phase is accepted and committed, delete the file.

## Agents

- Only roster roles from `~/.claude/agents/` are dispatched, named `<role>·<task>`
  (`implementer·T17`, `code-reviewer·P4`).
- Model, effort and maxTurns come from the role definition; never override them in a
  spawn.
- Agents edit with the Edit/Write tools, not shell heredocs, and keep tool output
  short (pipe long output through `tail`/`grep`).
- Agents never commit. one commit per phase, made by the orchestrator after Matej
  accepts the gate, with a vault update.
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
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `bun test packs/agent-governance/tests/rules.test.ts`
Expected: PASS.

- [ ] **Step 5: Append to `profiles/power.md`**

```markdown
## Agent governance

Pack `packs/agent-governance/` (constitution: `packs/agent-governance/rules.md`).
Summary for the global CLAUDE.md: hierarchy planner → orchestrator → manager → Matej;
one commit per phase (≤ 10 phases per plan); agents never commit; roster roles only,
named `<role>·<task>`; model per role; ralph-loop only on Matej's explicit command;
Karpathy principles with loops bounded by maxTurns and the phase budget.
```

- [ ] **Step 6: Update `~/.claude/CLAUDE.md`**

Replace the whole section `## Definition of Done — závazné pořadí` (up to, not including, `### Multi-perspective verify`) with:
```markdown
## Definition of Done — závazné pořadí

Úkol / fáze je „hotová" AŽ po této sekvenci:

1. **Implementace + testy** dle TDD kontraktu (agenti necommitují).
2. **Phase gate:** code-simplifier → review panel (code-reviewer, security-reviewer,
   test-analyst) → verify (testy/build s výstupem).
3. **Matej akceptuje** fázi.
4. **Jeden commit za fázi** (Conventional Commits) + vault update.

Plán má max 10 fází; fáze = shipnutý modul. Tento krok patří do KAŽDÉHO plánu.
```
Then insert before `## TDD / testovací kontrakt`:
```markdown
## Agent governance (závazné)

Ústava: `~/projects/claude-setup/packs/agent-governance/rules.md` — hierarchie
planner → orchestrátor → manager → Matej; jen role z `~/.claude/agents/`, jméno
`<role>·<task>`; model per role; agenti necommitují; ralph-loop jen na můj příkaz;
incident = pauza + dotaz na mě.

## Karpathy principles

Think Before Coding · Simplicity First · Surgical Changes · Goal-Driven Execution
(smyčka ohraničená maxTurns a rozpočtem fáze). Plné znění v ústavě.
```

- [ ] **Step 7: Verify**

Run: `grep -c "Agent governance" ~/.claude/CLAUDE.md profiles/power.md && bun test packs/agent-governance/tests`
Expected: counts ≥ 1 for both files; tests PASS.

### Phase 2 gate

- [ ] Review: Matej reads `rules.md` and the CLAUDE.md diff (`git diff profiles/power.md`; `~/.claude/CLAUDE.md` is outside git — show the new sections with `sed -n '/Definition of Done/,/TDD/p' ~/.claude/CLAUDE.md`).
- [ ] Commit (only these paths, plus `profiles/power.md` per Step 0 decision):
```bash
git add packs/agent-governance/rules.md packs/agent-governance/tests/rules.test.ts profiles/power.md
git commit -m "feat(governance): constitution and karpathy rules"
```
- [ ] Vault line: `- 2026-10-08 — agent governance phase 2: constitution + Karpathy + phase-commit DoD in ~/.claude/CLAUDE.md`.

---

## Phase 3 — Engineering roster

### Task 3.1: Roster source of truth and role definitions

**Files:**
- Create: `packs/agent-governance/plugins/agent-governor/src/roster.ts`
- Create: `packs/agent-governance/agents/{planner,explorer,implementer,spec-reviewer,fixer,simplifier,code-reviewer,security-reviewer,test-analyst,failure-hunter}.md`
- Create: `packs/agent-governance/UPSTREAM.md`
- Create: `packs/agent-governance/tests/roster.test.ts`

**Interfaces:**
- Produces: `ROSTER: Record<string, RoleSpec>` and `type RoleSpec = { model: 'opus' | 'sonnet' | 'haiku'; effort: 'low' | 'medium' | 'high'; maxTurns: number; budgetTokens: number; canWrite: boolean; taskScoped: boolean }` exported from `src/roster.ts` (used by Tasks 5.x, 6.x, 7.x). Agent files named `<role>.md` with frontmatter `name` = role.

- [ ] **Step 1: Write the failing test**

`packs/agent-governance/tests/roster.test.ts`:
```typescript
import { expect, test } from 'bun:test'
import { ROSTER } from '../plugins/agent-governor/src/roster.ts'

const dir = new URL('../agents/', import.meta.url)

function frontmatter(text: string): Record<string, string> {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/)
  if (!m) throw new Error('no frontmatter')
  const out: Record<string, string> = {}
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':')
    if (i > 0 && !line.startsWith(' ')) out[line.slice(0, i).trim()] = line.slice(i + 1).trim()
  }
  return out
}

for (const [role, spec] of Object.entries(ROSTER)) {
  test(`${role}.md matches ROSTER`, async () => {
    const text = await Bun.file(new URL(`${role}.md`, dir)).text()
    const fm = frontmatter(text)
    expect(fm.name).toBe(role)
    expect(fm.model).toBe(spec.model)
    expect(fm.effort).toBe(spec.effort)
    expect(Number(fm.maxTurns)).toBe(spec.maxTurns)
    expect(text).not.toMatch(/PROACTIVELY|MUST BE USED/i)
    expect(text).toContain('## Output contract')
    if (!spec.canWrite) expect(fm.tools ?? '').not.toMatch(/\b(Edit|Write)\b/)
  })
}

test('security roles never run on sonnet or haiku', () => {
  for (const r of ['security-reviewer', 'code-reviewer']) expect(ROSTER[r].model).toBe('opus')
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `bun test packs/agent-governance/tests/roster.test.ts`
Expected: FAIL (module `roster.ts` not found).

- [ ] **Step 3: Write `src/roster.ts`**

```typescript
export type RoleSpec = {
  model: 'opus' | 'sonnet' | 'haiku'
  effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max'
  maxTurns: number
  budgetTokens: number // all tokens incl. cache reads, per task
  canWrite: boolean
  taskScoped: boolean // spawned per task (T<n>) rather than per phase gate (P<n>)
}

export const ROSTER: Record<string, RoleSpec> = {
  planner: { model: 'opus', effort: 'xhigh', maxTurns: 40, budgetTokens: 4_000_000, canWrite: false, taskScoped: false },
  explorer: { model: 'sonnet', effort: 'low', maxTurns: 15, budgetTokens: 1_000_000, canWrite: false, taskScoped: true },
  mechanic: { model: 'sonnet', effort: 'low', maxTurns: 30, budgetTokens: 2_000_000, canWrite: true, taskScoped: true },
  implementer: { model: 'opus', effort: 'medium', maxTurns: 60, budgetTokens: 6_000_000, canWrite: true, taskScoped: true },
  'spec-reviewer': { model: 'opus', effort: 'medium', maxTurns: 25, budgetTokens: 1_500_000, canWrite: false, taskScoped: true },
  fixer: { model: 'opus', effort: 'medium', maxTurns: 30, budgetTokens: 2_000_000, canWrite: true, taskScoped: true },
  simplifier: { model: 'opus', effort: 'high', maxTurns: 40, budgetTokens: 3_000_000, canWrite: true, taskScoped: false },
  'code-reviewer': { model: 'opus', effort: 'high', maxTurns: 30, budgetTokens: 3_000_000, canWrite: false, taskScoped: false },
  'security-reviewer': { model: 'opus', effort: 'high', maxTurns: 30, budgetTokens: 3_000_000, canWrite: false, taskScoped: false },
  'test-analyst': { model: 'opus', effort: 'medium', maxTurns: 20, budgetTokens: 1_500_000, canWrite: false, taskScoped: false },
  'failure-hunter': { model: 'opus', effort: 'medium', maxTurns: 20, budgetTokens: 1_500_000, canWrite: false, taskScoped: false },
}
```
(Design roles are added in Task 8.1.)

- [ ] **Step 4: Write the shared contract block**

Every agent body ends with this block verbatim:
```markdown
## Output contract

- Work only on the task in your prompt and only in its allowed paths.
- Edit files with Edit/Write; never rewrite files through shell heredocs.
- Keep tool output short: pipe long output through `tail -n 40` or `grep`.
- Never run `git commit` or `git push`.
- Final message = your report, nothing else, at most 15 lines:
  `status` (done | partial | blocked), `summary`, `files`, `tests` (one line), `concerns`.
- If you hit a blocker or your instructions conflict, stop and report `blocked`.
```

- [ ] **Step 5: Write the ten agent files**

Each file = frontmatter below + body + Output contract block. Body sources (copy the body below the source's frontmatter, delete every line matching `PROACTIVELY|MUST BE USED|Use this agent`, then append the role rules listed):

`planner.md`
```markdown
---
name: planner
description: Writes or revises an implementation plan with at most 10 phases, each a shipped module, with phase headers (budgets, gate, allowed paths). Dispatched by the orchestrator only.
tools: Read, Grep, Glob
model: opus
effort: xhigh
maxTurns: 40
---
```
Body: ECC `agents/planner.md` (`curl -sL https://raw.githubusercontent.com/affaan-m/everything-claude-code/main/agents/planner.md`). Role rules: "Output a plan in superpowers writing-plans format. At most 10 phases; each phase = one shipped module = one commit. Each phase starts with a YAML header with keys plan, phase, name, tasks, budget_tokens, role_budgets, fix_rounds_max, gate, allowed_paths, verify_cmd, approved_by_matej: false."

`explorer.md`
```markdown
---
name: explorer
description: Read-only code locator; returns file:line facts for one question. Dispatched by the orchestrator only.
tools: Read, Grep, Glob
model: haiku
effort: low
maxTurns: 15
---
```
Body: official `~/.claude/plugins/marketplaces/claude-plugins-official/plugins/feature-dev/agents/code-explorer.md`. Role rules: "Answer only the question asked; return a table `file:line — fact`; no code suggestions."

`implementer.md`
```markdown
---
name: implementer
description: Implements exactly one plan task with TDD inside its allowed paths. Dispatched by the orchestrator only.
tools: Read, Edit, Write, Bash, Grep, Glob
model: sonnet
effort: medium
maxTurns: 60
skills: [superpowers:test-driven-development]
---
```
Body (own, based on superpowers implementer-prompt + ECC tdd-guide):
```markdown
You implement one task from an approved plan phase.

1. Read the task brief in your prompt; read only files it names or that its tests need.
2. RED: write the failing test from the brief; run it and see it fail for the right reason.
3. GREEN: write the minimum code to pass; run the task's tests.
4. REFACTOR only inside the task's files; run the tests again.
5. Run the phase verify command from your prompt once at the end.

If the brief is ambiguous, stop and report `blocked` with the question. Do not touch
files outside the allowed paths, even to fix something you notice — list it in
`concerns` instead.
```

`spec-reviewer.md`
```markdown
---
name: spec-reviewer
description: Reviews one task's diff against its brief (spec compliance and obvious quality issues). Dispatched by the orchestrator only.
tools: Read, Grep, Glob, Bash
model: sonnet
effort: medium
maxTurns: 25
---
```
Body (own, based on superpowers task-reviewer-prompt):
```markdown
You review one task. Read the brief and `git diff <base> -- <allowed paths>` from your
prompt. Check: every requirement of the brief is implemented and tested; nothing
outside the brief was added; tests are meaningful (they would fail without the code).
Run the task's tests once. Return JSON matching the schema in your prompt: `verdict`
(pass | fail) and `findings` (severity critical | important | minor, file, issue).
Only critical/important findings block. Never edit files.
```

`fixer.md`
```markdown
---
name: fixer
description: Fixes only the listed review findings for one task. Dispatched by the orchestrator only.
tools: Read, Edit, Bash, Grep, Glob
model: sonnet
effort: medium
maxTurns: 30
---
```
Body: ECC `agents/build-error-resolver.md`. Role rules: "Fix exactly the findings in your prompt, nothing else; run the task's tests after each fix."

`simplifier.md`
```markdown
---
name: simplifier
description: Simplifies the phase diff without changing behavior. Dispatched by the orchestrator at a phase gate only.
tools: Read, Edit, Grep, Glob, Bash
model: sonnet
effort: medium
maxTurns: 40
---
```
Body: official `~/.claude/plugins/marketplaces/claude-plugins-official/plugins/code-simplifier/agents/code-simplifier.md`. Role rules: "Scope = files in `git diff <base> --name-only`; keep all tests green; no renames of public interfaces."

`code-reviewer.md`
```markdown
---
name: code-reviewer
description: Phase-gate code review of the phase diff (correctness, project guidelines, maintainability). Dispatched by the orchestrator at a phase gate only.
tools: Read, Grep, Glob, Bash
model: opus
effort: high
maxTurns: 30
skills: [code-review]
---
```
Body: official `pr-review-toolkit/agents/code-reviewer.md` + the checklist sections of ECC `typescript-reviewer.md` and `python-reviewer.md`. Role rules: "Review `git diff <base>`; return JSON (verdict, findings); never edit files."

`security-reviewer.md`
```markdown
---
name: security-reviewer
description: Phase-gate security review (OWASP Top 10, secrets, injection, auth, unsafe input handling). Dispatched by the orchestrator at a phase gate only.
tools: Read, Grep, Glob, Bash
model: opus
effort: high
maxTurns: 30
skills: [security-review]
---
```
Body: ECC `agents/security-reviewer.md`. Role rules: "Review `git diff <base>`; follow the built-in /security-review method; return JSON (verdict, findings); never edit files."

`test-analyst.md`
```markdown
---
name: test-analyst
description: Phase-gate review of test coverage and test quality for the phase diff. Dispatched by the orchestrator at a phase gate only.
tools: Read, Grep, Glob
model: sonnet
effort: medium
maxTurns: 20
---
```
Body: official `pr-review-toolkit/agents/pr-test-analyzer.md`. Role rules: "Return JSON (verdict, findings); never edit files."

`failure-hunter.md`
```markdown
---
name: failure-hunter
description: Phase-gate search for silent failures, swallowed errors and bad fallbacks in the phase diff. Dispatched by the orchestrator at a phase gate only.
tools: Read, Grep, Glob
model: sonnet
effort: medium
maxTurns: 20
---
```
Body: official `pr-review-toolkit/agents/silent-failure-hunter.md`. Role rules: "Return JSON (verdict, findings); never edit files."

- [ ] **Step 6: Write `UPSTREAM.md`**

```markdown
# Upstream sources of agent prompts

| Agent | Source | License |
|---|---|---|
| planner | affaan-m/everything-claude-code `agents/planner.md` @ <commit> | MIT |
| explorer | anthropics claude-plugins-official `feature-dev/agents/code-explorer.md` | see plugin LICENSE |
| implementer | own; based on obra/superpowers `subagent-driven-development/implementer-prompt.md` + ECC `tdd-guide.md` | MIT |
| spec-reviewer | own; based on superpowers `task-reviewer-prompt.md` | MIT |
| fixer | ECC `agents/build-error-resolver.md` | MIT |
| simplifier | claude-plugins-official `code-simplifier/agents/code-simplifier.md` | see plugin LICENSE |
| code-reviewer | claude-plugins-official `pr-review-toolkit/agents/code-reviewer.md` + ECC `typescript-reviewer.md`, `python-reviewer.md` | see plugin LICENSE / MIT |
| security-reviewer | ECC `agents/security-reviewer.md` | MIT |
| test-analyst | claude-plugins-official `pr-review-toolkit/agents/pr-test-analyzer.md` | see plugin LICENSE |
| failure-hunter | claude-plugins-official `pr-review-toolkit/agents/silent-failure-hunter.md` | see plugin LICENSE |
| Karpathy principles | forrestchang/andrej-karpathy-skills `CLAUDE.md` | MIT |
| Remotion skills | remotion-dev/skills | Remotion license: (S6 result from SPIKES.md) |
| HyperFrames skills | heygen-com/hyperframes | Apache-2.0 |
```
Replace `<commit>` with `git ls-remote https://github.com/affaan-m/everything-claude-code HEAD | cut -c1-7`; copy the license line of each official plugin from its `LICENSE` file (`head -3 <plugin>/LICENSE`) into the table.

- [ ] **Step 7: Run the tests to verify they pass**

Run: `bun test packs/agent-governance/tests`
Expected: PASS (10 roster tests + 1 security test + rules test).

### Phase 3 gate

- [ ] Matej skims the ten agent files.
- [ ] Commit:
```bash
git add packs/agent-governance/agents packs/agent-governance/UPSTREAM.md packs/agent-governance/tests/roster.test.ts packs/agent-governance/plugins/agent-governor/src/roster.ts
git commit -m "feat(governance): engineering agent roster"
```
- [ ] Vault line: `- 2026-10-08 — agent governance phase 3: 10 engineering roles (curated from official plugins, ECC, superpowers)`.

---

## Phase 4 — Orchestrator workflow and install

### Task 4.1: `phase-run` workflow

**Files:**
- Create: `packs/agent-governance/workflows/phase-run.js`
- Create: `packs/agent-governance/fixtures/hello/` (`package.json`, `add.js`, `add.test.js`, `phase.json`, `brief-1.md`)

**Interfaces:**
- Consumes: agent definitions from Task 3.1 (by `agentType` = role name).
- Produces: saved workflow `/phase-run` taking `args = { header: PhaseHeader, briefs: Record<string, string>, base: string }`, returning `{ phase, results, gate?, stopped? }`.

- [ ] **Step 1: Write the fixture (the failing check)**

`fixtures/hello/package.json`:
```json
{ "name": "hello-fixture", "private": true, "type": "module", "scripts": { "test": "bun test" } }
```
`fixtures/hello/add.js`:
```javascript
export function add(a, b) {
  throw new Error('not implemented')
}
```
`fixtures/hello/brief-1.md`:
```markdown
Task 1: implement `add(a, b)` in `add.js` returning the sum of two numbers.
Add `add.test.js` with bun tests for 1+2=3 and -1+1=0. Allowed paths: add.js, add.test.js.
```
`fixtures/hello/phase.json`:
```json
{
  "plan": "fixture-hello", "phase": 1, "name": "Hello add",
  "tasks": [1], "budget_tokens": 3000000,
  "role_budgets": { "implementer": 1500000, "spec-reviewer": 500000, "fixer": 500000 },
  "fix_rounds_max": 1, "gate": ["code-reviewer"],
  "allowed_paths": { "1": ["add.js", "add.test.js"] },
  "verify_cmd": "bun test", "approved_by_matej": true
}
```
Run: `cd packs/agent-governance/fixtures/hello && bun test`
Expected: FAIL (no tests / add throws) — this is what the workflow must fix.

- [ ] **Step 2: Write `workflows/phase-run.js`**

```javascript
export const meta = {
  name: 'phase-run',
  description: 'Run one approved plan phase: tasks with capped fix rounds, then the gate panel. Stops for Matej.',
}

const h = args && args.header
if (!h || h.approved_by_matej !== true) throw new Error('Phase header missing or not approved by Matej')
if (!args.base) throw new Error('args.base (phase base commit) is required')

const REPORT = {
  type: 'object',
  required: ['status', 'summary', 'files', 'tests', 'concerns'],
  properties: {
    status: { type: 'string', enum: ['done', 'partial', 'blocked'] },
    summary: { type: 'string' },
    files: { type: 'array', items: { type: 'string' } },
    tests: { type: 'string' },
    concerns: { type: 'array', items: { type: 'string' } },
  },
}

const REVIEW = {
  type: 'object',
  required: ['verdict', 'findings'],
  properties: {
    verdict: { type: 'string', enum: ['pass', 'fail'] },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        required: ['severity', 'file', 'issue'],
        properties: {
          severity: { type: 'string', enum: ['critical', 'important', 'minor'] },
          file: { type: 'string' },
          issue: { type: 'string' },
        },
      },
    },
  },
}

const GATE_REVIEWERS = ['code-reviewer', 'security-reviewer', 'test-analyst', 'failure-hunter', 'design-reviewer']

function run(role, id, prompt, schema) {
  return agent(prompt, {
    agentType: role,
    label: `${role}·${id}`,
    phase: id.startsWith('P') ? 'Gate' : `Task ${id}`,
    schema,
  })
}

function blocking(review) {
  return review ? review.findings.filter((f) => f.severity !== 'minor') : [{ severity: 'critical', file: '-', issue: 'review agent returned nothing' }]
}

const results = []
log(`Phase ${h.phase} — ${h.name}: ${h.tasks.length} task(s), fix rounds ≤ ${h.fix_rounds_max}`)

for (const n of h.tasks) {
  const id = `T${n}`
  const brief = args.briefs[String(n)]
  if (!brief) throw new Error(`No brief for task ${n}`)
  const allowed = (h.allowed_paths[String(n)] || []).join(', ')
  const ctx = `Phase ${h.phase} (${h.name}), task ${id}.\nAllowed paths: ${allowed}\nBase commit: ${args.base}\nVerify command: ${h.verify_cmd}\n\n`

  const impl = await run('implementer', id, `${ctx}${brief}`, REPORT)
  if (!impl || impl.status !== 'done') {
    results.push({ id, stage: 'implement', impl })
    log(`${id} stopped at implement (${impl ? impl.status : 'no result'})`)
    return { phase: h.phase, stopped: id, results }
  }

  let review = await run('spec-reviewer', id, `${ctx}Review this task against its brief. Diff: git diff ${args.base} -- ${allowed}\n\nBrief:\n${brief}`, REVIEW)
  let round = 0
  while (blocking(review).length && round < h.fix_rounds_max) {
    round += 1
    const open = JSON.stringify(blocking(review))
    await run('fixer', id, `${ctx}Fix round ${round}/${h.fix_rounds_max}. Fix ONLY these findings:\n${open}`, REPORT)
    review = await run('spec-reviewer', id, `${ctx}Re-review: verify ONLY these findings are fixed:\n${open}`, REVIEW)
  }
  if (blocking(review).length) {
    results.push({ id, stage: 'review', review, rounds: round })
    log(`${id} still has blocking findings after ${round} round(s)`)
    return { phase: h.phase, stopped: id, results }
  }
  results.push({ id, impl, review, rounds: round })
}

const pid = `P${h.phase}`
const diff = `git diff ${args.base}`
if (h.gate.includes('simplifier')) {
  await run('simplifier', pid, `Phase ${h.phase} gate. Simplify the phase diff (${diff}) without changing behavior. Verify with: ${h.verify_cmd}`, REPORT)
}
const panelRoles = h.gate.filter((r) => GATE_REVIEWERS.includes(r))
const panel = await parallel(panelRoles.map((r) => () => run(r, pid, `Phase ${h.phase} gate review as ${r}. Diff: ${diff}. Verify command: ${h.verify_cmd}`, REVIEW)))

return { phase: h.phase, results, gate: panelRoles.map((role, i) => ({ role, review: panel[i] })) }
```

- [ ] **Step 3: Install the workflow and agents locally for the test run**

Run:
```bash
mkdir -p ~/.claude/workflows ~/.claude/agents
cp packs/agent-governance/workflows/phase-run.js ~/.claude/workflows/phase-run.js
cp packs/agent-governance/agents/*.md ~/.claude/agents/
```

- [ ] **Step 4: Run the fixture phase**

Run: `cd /tmp && rm -rf hello-run && cp -r ~/projects/claude-setup/packs/agent-governance/fixtures/hello hello-run && cd hello-run && git init -q && git add -A && git commit -qm base && claude`
In the session type: `Run /phase-run with args {"header": <contents of phase.json>, "briefs": {"1": <contents of brief-1.md>}, "base": "<output of git rev-parse HEAD>"}` (paste the real values).
Expected: `/workflows` shows `implementer·T1`, `spec-reviewer·T1`, `code-reviewer·P1`; result has no `stopped`; `bun test` in `/tmp/hello-run` PASSES; `git log --oneline` still shows only `base` (agents did not commit).

- [ ] **Step 5: Record the run**

Append to `SPIKES.md` a row `| W1 | phase-run fixture | <PASS/FAIL>, agents: <n>, tokens per agent from /workflows: <list> | baseline for calibration |` with real values.

### Task 4.2: Install script and marketplace

**Files:**
- Create: `packs/agent-governance/install.sh`
- Create: `packs/agent-governance/install.md`
- Create: `.claude-plugin/marketplace.json`
- Create: `packs/agent-governance/tests/install.test.ts`

**Interfaces:**
- Produces: `install.sh [--target DIR]` copies `agents/*.md` → `DIR/agents/`, `workflows/*.js` → `DIR/workflows/` (DIR default `~/.claude`), adds alias `claude-team` to `~/.zshrc` once (skipped when `--target` is given). Marketplace `claude-setup` lists plugin `agent-governor`.

- [ ] **Step 1: Write the failing test**

`packs/agent-governance/tests/install.test.ts`:
```typescript
import { expect, test } from 'bun:test'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('install.sh copies agents and workflows into the target', async () => {
  const target = mkdtempSync(join(tmpdir(), 'gov-'))
  const script = new URL('../install.sh', import.meta.url).pathname
  const p = Bun.spawnSync(['bash', script, '--target', target])
  expect(p.exitCode).toBe(0)
  expect(readdirSync(join(target, 'agents'))).toContain('implementer.md')
  expect(readdirSync(join(target, 'workflows'))).toContain('phase-run.js')
  const again = Bun.spawnSync(['bash', script, '--target', target])
  expect(again.exitCode).toBe(0)
})

test('marketplace lists agent-governor', async () => {
  const m = await Bun.file(new URL('../../../.claude-plugin/marketplace.json', import.meta.url)).json()
  expect(m.name).toBe('claude-setup')
  expect(m.plugins.map((p: { name: string }) => p.name)).toContain('agent-governor')
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `bun test packs/agent-governance/tests/install.test.ts`
Expected: FAIL (`install.sh` missing).

- [ ] **Step 3: Write `install.sh`**

```bash
#!/usr/bin/env bash
# Installs agent-governance roles and workflows. Copies (not symlinks): Claude Code
# refuses symlinked workflow files.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
target="$HOME/.claude"
if [[ "${1:-}" == "--target" ]]; then target="$2"; custom=1; else custom=0; fi

mkdir -p "$target/agents" "$target/workflows"
cp "$here"/agents/*.md "$target/agents/"
cp "$here"/workflows/*.js "$target/workflows/"
echo "installed $(ls "$here"/agents/*.md | wc -l | tr -d ' ') agents and $(ls "$here"/workflows/*.js | wc -l | tr -d ' ') workflow(s) into $target"

if [[ $custom -eq 0 ]]; then
  alias_line="alias claude-team='CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1 claude --effort xhigh --teammate-mode tmux'"
  grep -qxF "$alias_line" "$HOME/.zshrc" 2>/dev/null || echo "$alias_line" >> "$HOME/.zshrc"
  echo "plugin: claude plugin marketplace add $(cd "$here/../.." && pwd) && claude plugin install agent-governor@claude-setup"
fi
```

- [ ] **Step 4: Write `.claude-plugin/marketplace.json`**

```json
{
  "name": "claude-setup",
  "owner": { "name": "Matej Hirnšal" },
  "plugins": [
    {
      "name": "agent-governor",
      "source": "./packs/agent-governance/plugins/agent-governor",
      "description": "Agent governance mod: spawn/commit/ralph guards, watchdog + manager incidents, agent-board pane"
    }
  ]
}
```

- [ ] **Step 5: Write `install.md`**

```markdown
# Agent governance — install

1. `claude --version` ≥ 2.1.287 (`brew upgrade --cask claude-code`).
2. `bash packs/agent-governance/install.sh` — roles → `~/.claude/agents/`, workflows →
   `~/.claude/workflows/`, alias `claude-team` in `~/.zshrc`.
3. Mod: `claude plugin marketplace add ~/projects/claude-setup` then
   `claude plugin install agent-governor@claude-setup`; in a session `/plugin` must show
   `agent-governor` among active mods.
4. Dashboard: `claude plugin marketplace add simple10/agents-observe` then
   `claude plugin install agents-observe` (needs Docker).
5. Video skills (motion-designer): `bunx skills add remotion-dev/skills` and
   `bunx skills add heygen-com/hyperframes`; ffmpeg via `brew install ffmpeg`.
6. Re-run step 2 after every change in `agents/` or `workflows/`.
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `chmod +x packs/agent-governance/install.sh && bun test packs/agent-governance/tests`
Expected: PASS.

### Phase 4 gate

- [ ] Matej reviews the fixture run result (Task 4.1 Step 4) and `install.md`.
- [ ] Commit:
```bash
git add packs/agent-governance/workflows packs/agent-governance/fixtures packs/agent-governance/install.sh packs/agent-governance/install.md packs/agent-governance/tests/install.test.ts packs/agent-governance/SPIKES.md .claude-plugin/marketplace.json
git commit -m "feat(governance): phase-run workflow and installer"
```
- [ ] Vault line: `- 2026-10-08 — agent governance phase 4: /phase-run workflow + install.sh + local marketplace`.

---

## Phase 5 — Governor mod: identity, phase rules, guards

All mod tests run with `claude plugin test packs/agent-governance/plugins/agent-governor` (test files import `describe`, `test`, `expect` from `claude-code/testing`; the runner has no fs/network, so logic lives in pure modules).

### Task 5.1: Plugin scaffold and agent names

**Files:**
- Create: `plugins/agent-governor/.claude-plugin/plugin.json`
- Create: `plugins/agent-governor/hooks/hooks.json`
- Create: `plugins/agent-governor/src/names.ts`
- Test: `plugins/agent-governor/tests/names.test.ts`

(All paths in Phases 5–7 are relative to `packs/agent-governance/`.)

**Interfaces:**
- Produces: `parseAgentName(label: string): { role: string; task: string } | null`, `formatAgentName(role: string, task: string): string`, `SEP = '·'`.

- [ ] **Step 1: Write the failing test**

```typescript
import { describe, expect, test } from 'claude-code/testing'
import { formatAgentName, parseAgentName } from '../src/names.ts'

describe('agent names', () => {
  test('parses role·task', () => {
    expect(parseAgentName('implementer·T17')).toEqual({ role: 'implementer', task: 'T17' })
    expect(parseAgentName('code-reviewer·P4')).toEqual({ role: 'code-reviewer', task: 'P4' })
  })
  test('rejects unmanaged labels', () => {
    expect(parseAgentName('Explore codebase')).toBe(null)
    expect(parseAgentName('implementer-T17')).toBe(null)
    expect(parseAgentName('implementer·X1')).toBe(null)
  })
  test('formats', () => {
    expect(formatAgentName('fixer', 'T3')).toBe('fixer·T3')
  })
})
```

- [ ] **Step 2: Run it to verify it fails**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor`
Expected: FAIL (cannot resolve `../src/names.ts`).

- [ ] **Step 3: Write scaffold and `names.ts`**

`.claude-plugin/plugin.json`:
```json
{ "name": "agent-governor", "version": "0.1.0", "description": "Agent governance: guards, watchdog, manager incidents, agent-board pane", "author": { "name": "Matej Hirnšal" } }
```
`hooks/hooks.json`:
```json
{ "modules": ["./register.ts"] }
```
`src/names.ts`:
```typescript
export const SEP = '·'
const NAME = /^([a-z][a-z-]*)·([TP]\d+)$/

export function parseAgentName(label: string): { role: string; task: string } | null {
  const m = NAME.exec(label.trim())
  return m ? { role: m[1], task: m[2] } : null
}

export function formatAgentName(role: string, task: string): string {
  return `${role}${SEP}${task}`
}
```
Create `hooks/register.ts` with an empty module so the plugin loads:
```typescript
export function register(): void {}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor`
Expected: PASS.

### Task 5.2: Phase header and spawn decision

**Files:**
- Create: `plugins/agent-governor/src/phase.ts`
- Test: `plugins/agent-governor/tests/phase.test.ts`

**Interfaces:**
- Consumes: `ROSTER` (Task 3.1), `parseAgentName` (Task 5.1).
- Produces:
  - `type PhaseHeader = { plan: string; phase: number; name: string; tasks: number[]; budget_tokens: number; role_budgets: Record<string, number>; fix_rounds_max: number; gate: string[]; allowed_paths: Record<string, string[]>; verify_cmd: string; approved_by_matej: boolean }`
  - `PHASE_FILE = '.superpowers/runs/current-phase.json'`
  - `parsePhase(text: string): PhaseHeader` (throws `Error('invalid phase header: <field>')`)
  - `spawnDecision(h: PhaseHeader | null, label: string, phaseTokens: number): { allow: true; managed: boolean } | { allow: false; reason: string }`
  - `allowedPaths(h: PhaseHeader | null, task: string): string[] | null`
  - `matchesGlob(path: string, glob: string): boolean`

- [ ] **Step 1: Write the failing test**

```typescript
import { describe, expect, test } from 'claude-code/testing'
import { allowedPaths, matchesGlob, parsePhase, spawnDecision, type PhaseHeader } from '../src/phase.ts'

const H: PhaseHeader = {
  plan: 'p', phase: 4, name: 'Mesh', tasks: [17, 18], budget_tokens: 40_000_000,
  role_budgets: { implementer: 6_000_000 }, fix_rounds_max: 2,
  gate: ['simplifier', 'code-reviewer', 'security-reviewer'],
  allowed_paths: { '17': ['apps/shell/src/lib/core/**'] }, verify_cmd: 'bun test', approved_by_matej: true,
}

describe('parsePhase', () => {
  test('accepts a valid header', () => {
    expect(parsePhase(JSON.stringify(H)).phase).toBe(4)
  })
  test('rejects missing fields', () => {
    expect(() => parsePhase('{"phase": 1}')).toThrow('invalid phase header')
  })
})

describe('spawnDecision', () => {
  test('no phase → allow unmanaged (review focus 1, 2)', () => {
    expect(spawnDecision(null, 'implementer·T17', 0)).toEqual({ allow: true, managed: false })
    expect(spawnDecision(null, 'Explore codebase', 0)).toEqual({ allow: true, managed: false })
  })
  test('unapproved phase → passive', () => {
    expect(spawnDecision({ ...H, approved_by_matej: false }, 'whatever', 0)).toEqual({ allow: true, managed: false })
  })
  test('active phase allows planned task roles and gate roles', () => {
    expect(spawnDecision(H, 'implementer·T17', 0)).toEqual({ allow: true, managed: true })
    expect(spawnDecision(H, 'security-reviewer·P4', 0)).toEqual({ allow: true, managed: true })
  })
  test('active phase denies unplanned agents', () => {
    expect(spawnDecision(H, 'implementer·T99', 0)).toMatchObject({ allow: false })
    expect(spawnDecision(H, 'test-analyst·P4', 0)).toMatchObject({ allow: false })
    expect(spawnDecision(H, 'Explore codebase', 0)).toMatchObject({ allow: false })
    expect(spawnDecision(H, 'hacker·T17', 0)).toMatchObject({ allow: false })
  })
  test('planner may always re-plan the phase', () => {
    expect(spawnDecision(H, 'planner·P4', 0)).toEqual({ allow: true, managed: true })
  })
  test('exhausted phase budget denies', () => {
    expect(spawnDecision(H, 'implementer·T18', 40_000_000)).toMatchObject({ allow: false })
  })
})

describe('paths', () => {
  test('glob', () => {
    expect(matchesGlob('apps/shell/src/lib/core/a/b.ts', 'apps/shell/src/lib/core/**')).toBe(true)
    expect(matchesGlob('apps/shell/src/x.ts', 'apps/shell/src/lib/core/**')).toBe(false)
    expect(matchesGlob('add.js', 'add.js')).toBe(true)
    expect(matchesGlob('src/a.ts', 'src/*.ts')).toBe(true)
    expect(matchesGlob('src/a/b.ts', 'src/*.ts')).toBe(false)
  })
  test('allowedPaths per task, null when unscoped', () => {
    expect(allowedPaths(H, 'T17')).toEqual(['apps/shell/src/lib/core/**'])
    expect(allowedPaths(H, 'T18')).toBe(null)
    expect(allowedPaths(H, 'P4')).toBe(null)
    expect(allowedPaths(null, 'T17')).toBe(null)
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor`
Expected: FAIL (cannot resolve `../src/phase.ts`).

- [ ] **Step 3: Write `src/phase.ts`**

```typescript
import { parseAgentName } from './names.ts'
import { ROSTER } from './roster.ts'

export type PhaseHeader = {
  plan: string
  phase: number
  name: string
  tasks: number[]
  budget_tokens: number
  role_budgets: Record<string, number>
  fix_rounds_max: number
  gate: string[]
  allowed_paths: Record<string, string[]>
  verify_cmd: string
  approved_by_matej: boolean
  phases?: number[] // multi-phase run: all phase numbers; `phase` = the last one
}

export const PHASE_FILE = '.superpowers/runs/current-phase.json'

const REQUIRED: Record<keyof PhaseHeader, string> = {
  plan: 'string', phase: 'number', name: 'string', tasks: 'array', budget_tokens: 'number',
  role_budgets: 'object', fix_rounds_max: 'number', gate: 'array', allowed_paths: 'object',
  verify_cmd: 'string', approved_by_matej: 'boolean',
}

export function parsePhase(text: string): PhaseHeader {
  const raw = JSON.parse(text) as Record<string, unknown>
  for (const [key, kind] of Object.entries(REQUIRED)) {
    const v = raw[key]
    const ok = kind === 'array' ? Array.isArray(v) : typeof v === kind && v !== null
    if (!ok) throw new Error(`invalid phase header: ${key}`)
  }
  return raw as unknown as PhaseHeader
}

type Decision = { allow: true; managed: boolean } | { allow: false; reason: string }

export function spawnDecision(h: PhaseHeader | null, label: string, phaseTokens: number): Decision {
  if (!h || h.approved_by_matej !== true) return { allow: true, managed: false }
  const id = parseAgentName(label)
  if (!id) return { allow: false, reason: `Phase ${h.phase} is active: dispatch only roster agents named <role>·<task> (got "${label}").` }
  const spec = ROSTER[id.role]
  if (!spec) return { allow: false, reason: `Unknown role "${id.role}" — not in the roster.` }
  if (phaseTokens >= h.budget_tokens) return { allow: false, reason: `Phase ${h.phase} budget (${h.budget_tokens} tokens) is exhausted. Ask Matej.` }
  if (id.role === 'planner' && id.task === `P${h.phase}`) return { allow: true, managed: true }
  if (spec.taskScoped) {
    const n = Number(id.task.slice(1))
    if (id.task.startsWith('T') && h.tasks.includes(n)) return { allow: true, managed: true }
    return { allow: false, reason: `${label} is not a task of phase ${h.phase} (tasks: ${h.tasks.join(', ')}).` }
  }
  if (id.task === `P${h.phase}` && h.gate.includes(id.role)) return { allow: true, managed: true }
  return { allow: false, reason: `${label} is not in the gate of phase ${h.phase} (gate: ${h.gate.join(', ')}).` }
}

export function allowedPaths(h: PhaseHeader | null, task: string): string[] | null {
  if (!h || !task.startsWith('T')) return null
  return h.allowed_paths[task.slice(1)] ?? null
}

export function matchesGlob(path: string, glob: string): boolean {
  let re = ''
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]
    if (c === '*' && glob[i + 1] === '*') { re += '.*'; i++ }
    else if (c === '*') re += '[^/]*'
    else if ('.+?^${}()|[]\\'.includes(c)) re += `\\${c}`
    else re += c
  }
  return new RegExp(`^${re}$`).test(path)
}
```
Note: `taskScoped` roles (explorer, implementer, spec-reviewer, fixer) use `T<n>`; phase roles use `P<n>`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor`
Expected: PASS.

### Task 5.3: Guards

**Files:**
- Create: `plugins/agent-governor/src/guards.ts`
- Test: `plugins/agent-governor/tests/guards.test.ts`

**Interfaces:**
- Produces: `isCommitCommand(cmd: string): boolean`, `isRalphSkill(skill: string): boolean`, `ralphArgsProblem(args: string): string | null`, `normalizeCommand(cmd: string): string`, `toRepoPath(abs: string, cwd: string): string`, constants `COMMIT_DENY`, `RALPH_DENY`, `STOP_DENY`.

- [ ] **Step 1: Write the failing test**

```typescript
import { describe, expect, test } from 'claude-code/testing'
import { isCommitCommand, isRalphSkill, normalizeCommand, ralphArgsProblem, toRepoPath } from '../src/guards.ts'

describe('guards', () => {
  test('commit detection', () => {
    expect(isCommitCommand('git commit -m "x"')).toBe(true)
    expect(isCommitCommand('cd a && git commit -qm x')).toBe(true)
    expect(isCommitCommand('git -C repo push origin main')).toBe(true)
    expect(isCommitCommand('git status && git diff')).toBe(false)
    expect(isCommitCommand('echo "git commit"')).toBe(false)
  })
  test('ralph detection', () => {
    expect(isRalphSkill('ralph-loop:ralph-loop')).toBe(true)
    expect(isRalphSkill('superpowers:brainstorming')).toBe(false)
  })
  test('ralph args need --max-iterations', () => {
    expect(ralphArgsProblem('fix the tests --max-iterations 5')).toBe(null)
    expect(ralphArgsProblem('fix the tests')).toContain('--max-iterations')
  })
  test('normalize', () => {
    expect(normalizeCommand('  bunx   vitest run\n --project unit ')).toBe('bunx vitest run --project unit')
  })
  test('repo-relative paths', () => {
    expect(toRepoPath('/r/apps/a.ts', '/r')).toBe('apps/a.ts')
    expect(toRepoPath('apps/a.ts', '/r')).toBe('apps/a.ts')
    expect(toRepoPath('/other/a.ts', '/r')).toBe('/other/a.ts')
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor`
Expected: FAIL (cannot resolve `../src/guards.ts`).

- [ ] **Step 3: Write `src/guards.ts`**

```typescript
export const COMMIT_DENY = 'Agents never commit or push. Leave changes uncommitted; the orchestrator commits once per phase after Matej accepts.'
export const RALPH_DENY = 'ralph-loop runs only when Matej types /ralph-loop himself.'
export const STOP_DENY = 'STOP by supervisor: call no more tools. Reply now with your report (status, summary, files, tests, concerns) including what remains.'

function stripQuoted(cmd: string): string {
  return cmd.replace(/'[^']*'|"(?:[^"\\]|\\.)*"/g, '""')
}

export function isCommitCommand(cmd: string): boolean {
  return /(^|[;&|(]\s*|\s)git(\s+-C\s+\S+)?\s+(commit|push)\b/.test(stripQuoted(cmd))
}

export function isRalphSkill(skill: string): boolean {
  return /(^|:)ralph-loop$/.test(skill)
}

export function ralphArgsProblem(args: string): string | null {
  return /--max-iterations\s+\d+/.test(args) ? null : 'Add --max-iterations <n> and scope the loop to one task.'
}

export function normalizeCommand(cmd: string): string {
  return cmd.replace(/\s+/g, ' ').trim()
}

export function toRepoPath(path: string, cwd: string): string {
  const root = cwd.endsWith('/') ? cwd : `${cwd}/`
  return path.startsWith(root) ? path.slice(root.length) : path
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor`
Expected: PASS.

### Task 5.4: Wire spawn and guard hooks

**Files:**
- Modify: `plugins/agent-governor/hooks/register.ts` (replace the empty module)
- Create: `plugins/agent-governor/src/state.ts`
- Test: `plugins/agent-governor/tests/register.test.ts`

**Interfaces:**
- Consumes: Tasks 5.1–5.3.
- Produces: module state `state` (`src/state.ts`): `{ header: PhaseHeader | null; cwd: string; ralphToken: boolean }` and `loadHeader($): Promise<void>`; hooks `agent.spawn`, `prompt.submit`, `command.run`, `tool.call` (guards). Task 6.4 extends the same `tool.call` hook.

- [ ] **Step 1: Write the failing test**

```typescript
import { describe, expect, test } from 'claude-code/testing'

const spawnInput = (description: string, subagentType: string) => ({
  tool_use_id: 'tu1', prompt: 'do it', description, subagentType,
  provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5',
})

describe('register', () => {
  test('roster model is enforced for managed names; unmanaged untouched (review focus 2)', async ($, on) => {
    on('agent.spawn', async (_$, e) => ({ model: e.model ?? 'inherit', agentId: 'a1' }))
    const managed = await $.agent.spawn(spawnInput('security-reviewer·P4', 'security-reviewer') as never)
    expect(managed.model).toBe('opus')
    const free = await $.agent.spawn(spawnInput('Explore codebase', 'Explore') as never)
    expect(free.model).toBe('inherit')
  })

  test('subagent commit is denied; main loop commit runs (review focus 5)', async ($, on) => {
    on('tool.call', async () => ({ result: 'ok' }))
    const sub = await $.tool.call({ tool: 'Bash', command: 'git commit -m x', agentId: 'a1' } as never)
    expect(sub).toMatchObject({ deny: expect.any(String) })
    const main = await $.tool.call({ tool: 'Bash', command: 'git commit -m x' } as never)
    expect(main).toMatchObject({ result: 'ok' })
  })

  test('ralph skill from the model is denied', async ($, on) => {
    on('tool.call', async () => ({ result: 'ok' }))
    const r = await $.tool.call({ tool: 'Skill', skill: 'ralph-loop:ralph-loop' } as never)
    expect(r).toMatchObject({ deny: expect.any(String) })
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor`
Expected: FAIL (model is `inherit`, commit not denied).

- [ ] **Step 3: Write `src/state.ts`**

```typescript
import { PHASE_FILE, parsePhase, type PhaseHeader } from './phase.ts'

export const state: { header: PhaseHeader | null; cwd: string; ralphToken: boolean } = {
  header: null,
  cwd: '',
  ralphToken: false,
}

type Api = { session: { cwd: () => Promise<string> }; fs: { exists: (p: string) => Promise<boolean>; read: (p: string) => Promise<string> } }

export async function loadHeader($: Api): Promise<void> {
  try {
    state.cwd = await $.session.cwd()
    state.header = (await $.fs.exists(PHASE_FILE)) ? parsePhase(await $.fs.read(PHASE_FILE)) : null
  } catch {
    state.header = null
  }
}
```

- [ ] **Step 4: Write `hooks/register.ts`**

```typescript
import type { On } from 'claude-code'
import { COMMIT_DENY, RALPH_DENY, isCommitCommand, isRalphSkill, ralphArgsProblem } from '../src/guards.ts'
import { parseAgentName } from '../src/names.ts'
import { spawnDecision } from '../src/phase.ts'
import { ROSTER } from '../src/roster.ts'
import { loadHeader, state } from '../src/state.ts'

export function register(on: On): void {
  on('session.start', async ($, e, next) => {
    await loadHeader($)
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    if (e.origin.kind === 'composer' && /^\/ralph-loop\b/.test(e.text.trim())) state.ralphToken = true
    return next(e)
  })

  on('command.run', async ($, e, next) => {
    if (/ralph-loop/.test(e.command)) {
      const problem = ralphArgsProblem(e.args)
      if (problem) return { text: problem }
      state.ralphToken = true
    }
    return next(e)
  })

  on('agent.spawn', async ($, e, next) => {
    await loadHeader($)
    const decision = spawnDecision(state.header, e.description, 0)
    if (!decision.allow) return { deny: decision.reason }
    const id = parseAgentName(e.description)
    const spec = id ? ROSTER[id.role] : undefined
    return next(spec ? { ...e, model: spec.model } : e)
  })

  on('tool.call', async ($, e, next) => {
    if (e.tool === 'Skill' && isRalphSkill(String((e as { skill?: string }).skill ?? ''))) {
      if (e.agentId || !state.ralphToken) return { deny: RALPH_DENY }
      state.ralphToken = false
    }
    if (e.agentId && e.tool === 'Bash' && isCommitCommand(String((e as { command?: string }).command ?? ''))) {
      return { deny: COMMIT_DENY }
    }
    return next(e)
  })
}
```
(`spawnDecision` receives the phase token total in Task 6.4.)

Gating hooks (`agent.spawn`, `tool.call`) need an error handler or `claude plugin validate --strict` fails ("gating hook without .catch"). Governance fails open — a bug in the mod must never block Matej's work — and says so once per session:
```typescript
let warned = false
function failOpen($: { ui: { toast: (t: string) => void } }, e: unknown, next: (e: never) => unknown) {
  if (!warned) { warned = true; try { $.ui.toast('agent-governor: hook error, governance off for this call') } catch { /* no surface */ } }
  return next(e as never)
}
```
Append `.catch(failOpen)` to the `on('agent.spawn', …)` and `on('tool.call', …)` registrations (here and in Task 6.4).

- [ ] **Step 5: Run the tests to verify they pass**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor && claude plugin validate --strict packs/agent-governance/plugins/agent-governor`
Expected: tests PASS; validate lists hooks `session.start, prompt.submit, command.run, agent.spawn, tool.call` and calls `session.cwd, fs.exists, fs.read`, no errors.

### Phase 5 gate

- [ ] Gate review (orchestrator in this plan = me; reviewers dispatched once): `security-reviewer` over `git diff <phase-4-commit>` of the plugin directory; findings fixed.
- [ ] Matej accepts.
- [ ] Commit:
```bash
git add packs/agent-governance/plugins/agent-governor
git commit -m "feat(governance): governor mod guards"
```
- [ ] Vault line: `- 2026-10-08 — agent governance phase 5: agent-governor mod (spawn rules, commit ban, ralph guard)`.

---

## Phase 6 — Manager: ledger, watchdog, incidents

### Task 6.1: Ledger and watchdog

**Files:**
- Create: `plugins/agent-governor/src/ledger.ts`
- Create: `plugins/agent-governor/src/watchdog.ts`
- Test: `plugins/agent-governor/tests/watchdog.test.ts`

**Interfaces:**
- Consumes: `RoleSpec` (Task 3.1), `matchesGlob` (Task 5.2), `normalizeCommand` (Task 5.3).
- Produces:
  - `type Usage = { input_tokens: number; output_tokens: number; cache_read_input_tokens: number; cache_creation_input_tokens: number }`
  - `type AgentStats = { id: string; role: string; task: string; model: string; state: 'running' | 'paused' | 'stopped' | 'done'; turns: number; tokens: number; context: number; maxTurns: number; budgetTokens: number; filesWritten: string[]; lastCalls: string[]; cmdCounts: Record<string, number>; lastWriteTurn: number; lastAnswer: string; fired: string[] }`
  - `class Ledger { agents: Map<string, AgentStats>; phaseTokens: number; register(id, role, task, model, spec | undefined): AgentStats; ensure(id): AgentStats; recordStep(id, usage: Usage | null, answer: string): AgentStats; recordCall(id, summary: string, cmd?: string, file?: string): AgentStats; list(): AgentStats[] }`
  - `type Trigger = { kind: 'turns' | 'tokens' | 'phase-budget' | 'context' | 'scope' | 'loop' | 'stall'; detail: string }`
  - `evaluateStep(s: AgentStats, phaseTokens: number, phaseBudget: number | null): Trigger | null`
  - `evaluateCall(s: AgentStats, call: { cmd?: string; file?: string }, allowed: string[] | null): Trigger | null`
  - constants `TURN_RATIO = 0.7`, `TOKEN_RATIO = 0.7`, `PHASE_RATIO = 0.8`, `CONTEXT_LIMIT = 150_000`, `LOOP_REPEAT = 4`, `STALL_TURNS = 8`, `DEFAULT_SPEC`

- [ ] **Step 1: Write the failing test**

```typescript
import { describe, expect, test } from 'claude-code/testing'
import { Ledger } from '../src/ledger.ts'
import { evaluateCall, evaluateStep } from '../src/watchdog.ts'
import { ROSTER } from '../src/roster.ts'

const u = (n: number) => ({ input_tokens: 0, output_tokens: 0, cache_read_input_tokens: n, cache_creation_input_tokens: 0 })

describe('ledger', () => {
  test('counts turns, tokens, context and phase total', () => {
    const l = new Ledger()
    l.register('a1', 'implementer', 'T17', 'sonnet', ROSTER.implementer)
    l.recordStep('a1', u(1000), 'hi')
    l.recordStep('a1', u(3000), 'there')
    const s = l.ensure('a1')
    expect([s.turns, s.tokens, s.context, l.phaseTokens]).toEqual([2, 4000, 3000, 4000])
    expect(s.lastAnswer).toBe('there')
  })
  test('unknown agents get default limits', () => {
    const s = new Ledger().ensure('w9')
    expect(s.role).toBe('workflow')
    expect(s.maxTurns).toBe(60)
  })
})

describe('watchdog', () => {
  const fresh = () => {
    const l = new Ledger()
    l.register('a1', 'implementer', 'T17', 'sonnet', ROSTER.implementer)
    return l
  }
  test('turns at 70 %', () => {
    const l = fresh()
    for (let i = 0; i < 42; i++) l.recordStep('a1', u(10), '')
    expect(evaluateStep(l.ensure('a1'), l.phaseTokens, null)?.kind).toBe('turns')
  })
  test('fires each kind once', () => {
    const l = fresh()
    for (let i = 0; i < 42; i++) l.recordStep('a1', u(10), '')
    evaluateStep(l.ensure('a1'), 0, null)
    expect(evaluateStep(l.ensure('a1'), 0, null)).toBe(null)
  })
  test('tokens at 70 % of role budget', () => {
    const l = fresh()
    l.recordStep('a1', u(4_300_000), '')
    expect(evaluateStep(l.ensure('a1'), 0, null)?.kind).toBe('tokens')
  })
  test('context above 150k', () => {
    const l = fresh()
    l.recordStep('a1', u(160_000), '')
    expect(evaluateStep(l.ensure('a1'), 0, null)?.kind).toBe('context')
  })
  test('phase budget at 80 %', () => {
    const l = fresh()
    l.recordStep('a1', u(10), '')
    expect(evaluateStep(l.ensure('a1'), 32_000_000, 40_000_000)?.kind).toBe('phase-budget')
  })
  test('stall after 8 turns without writes', () => {
    const l = fresh()
    for (let i = 0; i < 9; i++) l.recordStep('a1', u(10), '')
    expect(evaluateStep(l.ensure('a1'), 0, null)?.kind).toBe('stall')
  })
  test('loop: same command 4x', () => {
    const l = fresh()
    let t = null
    for (let i = 0; i < 4; i++) {
      l.recordCall('a1', 'Bash: bun test', 'bun  test')
      t = evaluateCall(l.ensure('a1'), { cmd: 'bun test' }, null)
    }
    expect(t?.kind).toBe('loop')
  })
  test('scope: write outside allowed paths', () => {
    const l = fresh()
    expect(evaluateCall(l.ensure('a1'), { file: 'apps/x.ts' }, ['apps/core/**'])?.kind).toBe('scope')
    expect(evaluateCall(l.ensure('a1'), { file: 'apps/core/y.ts' }, ['apps/core/**'])).toBe(null)
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor`
Expected: FAIL (cannot resolve `../src/ledger.ts`).

- [ ] **Step 3: Write `src/ledger.ts`**

```typescript
import type { RoleSpec } from './roster.ts'
import { normalizeCommand } from './guards.ts'

export type Usage = {
  input_tokens: number
  output_tokens: number
  cache_read_input_tokens: number
  cache_creation_input_tokens: number
}

export type AgentStats = {
  id: string
  role: string
  task: string
  model: string
  state: 'running' | 'paused' | 'stopped' | 'done'
  turns: number
  tokens: number
  context: number
  maxTurns: number
  budgetTokens: number
  filesWritten: string[]
  lastCalls: string[]
  cmdCounts: Record<string, number>
  lastWriteTurn: number
  lastAnswer: string
  fired: string[]
}

export const DEFAULT_SPEC: RoleSpec = { model: 'sonnet', effort: 'medium', maxTurns: 60, budgetTokens: 6_000_000, canWrite: true, taskScoped: true }

export class Ledger {
  agents = new Map<string, AgentStats>()
  phaseTokens = 0

  register(id: string, role: string, task: string, model: string, spec: RoleSpec | undefined): AgentStats {
    const s = spec ?? DEFAULT_SPEC
    const stats: AgentStats = {
      id, role, task, model, state: 'running', turns: 0, tokens: 0, context: 0,
      maxTurns: s.maxTurns, budgetTokens: s.budgetTokens, filesWritten: [], lastCalls: [],
      cmdCounts: {}, lastWriteTurn: 0, lastAnswer: '', fired: [],
    }
    this.agents.set(id, stats)
    return stats
  }

  ensure(id: string): AgentStats {
    return this.agents.get(id) ?? this.register(id, 'workflow', '-', '?', undefined)
  }

  recordStep(id: string, usage: Usage | null, answer: string): AgentStats {
    const s = this.ensure(id)
    s.turns += 1
    if (answer) s.lastAnswer = answer
    if (usage) {
      const ctx = usage.input_tokens + usage.cache_read_input_tokens + usage.cache_creation_input_tokens
      const total = ctx + usage.output_tokens
      s.tokens += total
      s.context = ctx
      this.phaseTokens += total
    }
    return s
  }

  recordCall(id: string, summary: string, cmd?: string, file?: string): AgentStats {
    const s = this.ensure(id)
    s.lastCalls = [...s.lastCalls, summary].slice(-10)
    if (cmd) {
      const key = normalizeCommand(cmd)
      s.cmdCounts[key] = (s.cmdCounts[key] ?? 0) + 1
    }
    if (file) {
      if (!s.filesWritten.includes(file)) s.filesWritten.push(file)
      s.lastWriteTurn = s.turns
    }
    return s
  }

  list(): AgentStats[] {
    return [...this.agents.values()]
  }
}
```

- [ ] **Step 4: Write `src/watchdog.ts`**

```typescript
import type { AgentStats } from './ledger.ts'
import { normalizeCommand } from './guards.ts'
import { matchesGlob } from './phase.ts'

export const TURN_RATIO = 0.7
export const TOKEN_RATIO = 0.7
export const PHASE_RATIO = 0.8
export const CONTEXT_LIMIT = 150_000
export const LOOP_REPEAT = 4
export const STALL_TURNS = 8

export type Trigger = {
  kind: 'turns' | 'tokens' | 'phase-budget' | 'context' | 'scope' | 'loop' | 'stall'
  detail: string
}

function once(s: AgentStats, t: Trigger): Trigger | null {
  const key = t.kind === 'scope' || t.kind === 'loop' ? `${t.kind}:${t.detail}` : t.kind
  if (s.fired.includes(key)) return null
  s.fired.push(key)
  return t
}

export function evaluateStep(s: AgentStats, phaseTokens: number, phaseBudget: number | null): Trigger | null {
  const checks: Trigger[] = []
  if (s.turns >= Math.ceil(s.maxTurns * TURN_RATIO)) checks.push({ kind: 'turns', detail: `${s.turns}/${s.maxTurns} turns` })
  if (s.tokens >= s.budgetTokens * TOKEN_RATIO) checks.push({ kind: 'tokens', detail: `${s.tokens} of ${s.budgetTokens} tokens` })
  if (phaseBudget && phaseTokens >= phaseBudget * PHASE_RATIO) checks.push({ kind: 'phase-budget', detail: `phase ${phaseTokens} of ${phaseBudget} tokens` })
  if (s.context > CONTEXT_LIMIT) checks.push({ kind: 'context', detail: `context ${s.context} tokens` })
  if (s.turns - s.lastWriteTurn > STALL_TURNS) checks.push({ kind: 'stall', detail: `${s.turns - s.lastWriteTurn} turns without a file write` })
  for (const t of checks) {
    const hit = once(s, t)
    if (hit) return hit
  }
  return null
}

export function evaluateCall(s: AgentStats, call: { cmd?: string; file?: string }, allowed: string[] | null): Trigger | null {
  if (call.file && allowed && !allowed.some((g) => matchesGlob(call.file as string, g))) {
    return once(s, { kind: 'scope', detail: `write to ${call.file} outside ${allowed.join(', ')}` })
  }
  if (call.cmd) {
    const key = normalizeCommand(call.cmd)
    if ((s.cmdCounts[key] ?? 0) >= LOOP_REPEAT) return once(s, { kind: 'loop', detail: `"${key.slice(0, 80)}" ×${s.cmdCounts[key]}` })
  }
  return null
}
```
Note: the stall check only matters for writing roles; Task 6.4 skips `stall` for roles with `canWrite: false`.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor`
Expected: PASS.

### Task 6.2: Incident packet and manager verdict

**Files:**
- Create: `plugins/agent-governor/src/packet.ts`
- Create: `plugins/agent-governor/src/manager.ts`
- Test: `plugins/agent-governor/tests/manager.test.ts`

**Interfaces:**
- Consumes: `AgentStats`, `Trigger` (Task 6.1), `PhaseHeader` (Task 5.2).
- Produces: `PACKET_MAX = 12_000`; `buildPacket(s: AgentStats, t: Trigger, brief: { goal: string; allowed: string[] | null; budget: number }): string`; `type Verdict = { creep: boolean; kind: string; evidence: string; recommendation: string }`; `MANAGER_SYSTEM: string`; `assess(complete: (r: { model: string; system: string; prompt: string; maxTokens: number }) => Promise<string>, packet: string, t: Trigger): Promise<Verdict>`.

- [ ] **Step 1: Write the failing test**

```typescript
import { describe, expect, test } from 'claude-code/testing'
import { Ledger } from '../src/ledger.ts'
import { assess, buildPacket, PACKET_MAX } from '../src/manager.ts'
import { ROSTER } from '../src/roster.ts'

const stats = () => {
  const l = new Ledger()
  const s = l.register('a1', 'implementer', 'T17', 'sonnet', ROSTER.implementer)
  for (let i = 0; i < 30; i++) l.recordCall('a1', `Bash: ${'x'.repeat(500)} ${i}`)
  s.lastAnswer = 'y'.repeat(20_000)
  return s
}
const t = { kind: 'loop' as const, detail: '"bun test" ×5' }
const brief = { goal: 'Implement core state', allowed: ['apps/core/**'], budget: 6_000_000 }

describe('packet', () => {
  test('stays under the cap and keeps 10 calls', () => {
    const p = buildPacket(stats(), t, brief)
    expect(p.length <= PACKET_MAX).toBe(true)
    expect(JSON.parse(p).last_tool_calls.length).toBe(10)
  })
})

describe('assess', () => {
  test('parses a JSON verdict, also inside a code fence', async () => {
    const v = await assess(async () => '```json\n{"creep": true, "kind": "loop", "evidence": "same test 5x", "recommendation": "redirect"}\n```', '{}', t)
    expect(v).toEqual({ creep: true, kind: 'loop', evidence: 'same test 5x', recommendation: 'redirect' })
  })
  test('model failure still yields a verdict (review focus 4)', async () => {
    const v = await assess(async () => { throw new Error('overloaded') }, '{}', t)
    expect(v.kind).toBe('loop')
    expect(v.evidence).toContain('manager unavailable')
  })
  test('non-JSON reply yields a verdict with the raw text', async () => {
    const v = await assess(async () => 'I think it loops', '{}', t)
    expect(v.evidence).toContain('I think it loops')
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor`
Expected: FAIL (cannot resolve `../src/manager.ts`).

- [ ] **Step 3: Write `src/packet.ts`**

```typescript
import type { AgentStats } from './ledger.ts'
import type { Trigger } from './watchdog.ts'

export const PACKET_MAX = 12_000

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s)

export function buildPacket(s: AgentStats, t: Trigger, brief: { goal: string; allowed: string[] | null; budget: number }): string {
  const packet = {
    agent: `${s.role}·${s.task}`,
    trigger: t,
    brief: { goal: clip(brief.goal, 1500), allowed_paths: brief.allowed, budget_tokens: brief.budget },
    metrics: {
      turns: s.turns, max_turns: s.maxTurns, tokens: s.tokens, budget_tokens: s.budgetTokens,
      context: s.context, files_written: s.filesWritten.slice(-20), turns_since_write: s.turns - s.lastWriteTurn,
    },
    last_tool_calls: s.lastCalls.slice(-10).map((c) => clip(c, 160)),
    last_message_excerpt: clip(s.lastAnswer, 2000),
  }
  let text = JSON.stringify(packet)
  if (text.length > PACKET_MAX) {
    packet.last_message_excerpt = clip(s.lastAnswer, 500)
    packet.brief.goal = clip(brief.goal, 500)
    text = JSON.stringify(packet)
  }
  return text.slice(0, PACKET_MAX)
}
```

- [ ] **Step 4: Write `src/manager.ts`**

```typescript
import type { Trigger } from './watchdog.ts'
export { buildPacket, PACKET_MAX } from './packet.ts'

export type Verdict = { creep: boolean; kind: string; evidence: string; recommendation: string }

export const MANAGER_SYSTEM = `You are the manager of a team of coding agents. You receive one incident packet
about one agent: its task brief, metrics, its last tool calls and an excerpt of its
last message. Judge only from the packet. Decide whether the agent is creeping:
looping, drifting outside its brief or allowed paths, burning context without
progress, or doing work another role owns. Reply with JSON only:
{"creep": boolean, "kind": "loop|scope|drift|context|budget|stall|none",
 "evidence": "<= 2 sentences citing packet facts",
 "recommendation": "continue|raise-budget|redirect: <instruction>|stop|replan"}`

export async function assess(
  complete: (r: { model: string; system: string; prompt: string; maxTokens: number }) => Promise<string>,
  packet: string,
  t: Trigger,
): Promise<Verdict> {
  let raw = ''
  try {
    raw = await complete({ model: 'opus', system: MANAGER_SYSTEM, prompt: packet, maxTokens: 400 })
  } catch (err) {
    return { creep: true, kind: t.kind, evidence: `manager unavailable (${String(err).slice(0, 120)}); trigger: ${t.detail}`, recommendation: 'review' }
  }
  const json = raw.match(/\{[\s\S]*\}/)
  try {
    const v = JSON.parse(json ? json[0] : raw) as Verdict
    if (typeof v.creep === 'boolean' && typeof v.evidence === 'string') return v
  } catch {
    // fall through
  }
  return { creep: true, kind: t.kind, evidence: `unparsed manager reply: ${raw.slice(0, 300)}`, recommendation: 'review' }
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor`
Expected: PASS.

### Task 6.3: Decision dialog and serialization

**Files:**
- Create: `plugins/agent-governor/src/decide.ts`
- Test: `plugins/agent-governor/tests/decide.test.ts`

**Interfaces:**
- Consumes: `AgentStats`, `Trigger`, `Verdict`, `STOP_DENY` (Task 5.3).
- Produces: `OPTIONS: string[]` (4 labels; free text = redirect); `type Decision = { kind: 'continue' } | { kind: 'raise' } | { kind: 'stop'; replan: boolean } | { kind: 'redirect'; text: string }`; `mapAnswer(answer: string): Decision`; `questionText(s, t, v): string`; `applyDecision(s: AgentStats, d: Decision): { deny: string } | null`; `serial<T>(fn: () => Promise<T>): Promise<T>`.

- [ ] **Step 1: Write the failing test**

```typescript
import { describe, expect, test } from 'claude-code/testing'
import { applyDecision, mapAnswer, OPTIONS, serial } from '../src/decide.ts'
import { Ledger } from '../src/ledger.ts'
import { ROSTER } from '../src/roster.ts'

describe('decisions', () => {
  test('maps options and free text', () => {
    expect(mapAnswer(OPTIONS[0])).toEqual({ kind: 'continue' })
    expect(mapAnswer(OPTIONS[1])).toEqual({ kind: 'raise' })
    expect(mapAnswer(OPTIONS[2])).toEqual({ kind: 'stop', replan: false })
    expect(mapAnswer(OPTIONS[3])).toEqual({ kind: 'stop', replan: true })
    expect(mapAnswer('use the existing helper instead')).toEqual({ kind: 'redirect', text: 'use the existing helper instead' })
  })
  test('apply', () => {
    const s = new Ledger().register('a1', 'implementer', 'T1', 'sonnet', ROSTER.implementer)
    expect(applyDecision(s, { kind: 'continue' })).toBe(null)
    expect(applyDecision(s, { kind: 'raise' })).toBe(null)
    expect(s.budgetTokens).toBe(9_000_000)
    expect(applyDecision(s, { kind: 'redirect', text: 'x' })?.deny).toContain('x')
    expect(applyDecision(s, { kind: 'stop', replan: false })?.deny).toContain('STOP')
    expect(s.state).toBe('stopped')
  })
  test('serial runs dialogs one at a time (review focus 3)', async () => {
    const order: string[] = []
    const slow = (name: string, ms: number) => serial(async () => {
      order.push(`start ${name}`)
      await new Promise((r) => setTimeout(r, ms))
      order.push(`end ${name}`)
      return name
    })
    const results = await Promise.all([slow('a', 30), slow('b', 1)])
    expect(results).toEqual(['a', 'b'])
    expect(order).toEqual(['start a', 'end a', 'start b', 'end b'])
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor`
Expected: FAIL (cannot resolve `../src/decide.ts`).

- [ ] **Step 3: Write `src/decide.ts`**

```typescript
import { STOP_DENY } from './guards.ts'
import type { AgentStats } from './ledger.ts'
import type { Verdict } from './manager.ts'
import type { Trigger } from './watchdog.ts'

export const OPTIONS = ['Continue', 'Continue, budget +50 %', 'Stop: return partial result', 'Stop: send back to planner']

export type Decision =
  | { kind: 'continue' }
  | { kind: 'raise' }
  | { kind: 'stop'; replan: boolean }
  | { kind: 'redirect'; text: string }

export function mapAnswer(answer: string): Decision {
  const i = OPTIONS.indexOf(answer)
  if (i === 0) return { kind: 'continue' }
  if (i === 1) return { kind: 'raise' }
  if (i === 2) return { kind: 'stop', replan: false }
  if (i === 3) return { kind: 'stop', replan: true }
  return { kind: 'redirect', text: answer.trim() }
}

export function questionText(s: AgentStats, t: Trigger, v: Verdict): string {
  return [
    `${s.role}·${s.task} paused — ${t.kind}: ${t.detail}`,
    `Manager: ${v.creep ? 'creep' : 'no creep'} (${v.kind}) — ${v.evidence}`,
    `Recommendation: ${v.recommendation}`,
    'Pick an option, or type an instruction to redirect the agent.',
  ].join('\n')
}

export function applyDecision(s: AgentStats, d: Decision): { deny: string } | null {
  s.state = 'running'
  if (d.kind === 'continue') return null
  if (d.kind === 'raise') {
    s.budgetTokens = Math.round(s.budgetTokens * 1.5)
    s.fired = s.fired.filter((k) => k !== 'tokens')
    return null
  }
  if (d.kind === 'redirect') return { deny: `Supervisor instruction from Matej: ${d.text}. Adjust your approach and continue.` }
  s.state = 'stopped'
  return { deny: STOP_DENY }
}

let chain: Promise<unknown> = Promise.resolve()

export function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn)
  chain = run.catch(() => undefined)
  return run
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor`
Expected: PASS.

### Task 6.4: Wire watchdog, manager and pause into the mod

> Note (after the Phase 5 security gate, 2026-10-08): start from the hardened `hooks/register.ts` committed in Phase 5 — keep its guards (fail-closed commit/escape/MCP/run-header checks, composer-only ralph token cleared on `turn.complete`, `headerError` spawn denial, model override only for managed agents, `.catch(failOpen)` everywhere) and add the ledger, watchdog and pause on top. Two review items land here: pass the real `runtime.ledger.phaseTokens` to `spawnDecision`, and wire `allowedPaths`/`matchesGlob` (already rejects `..`) into the scope trigger. Deferred, not in this plan: a git `reference-transaction` hook as a hard backstop for subagent commits.

**Files:**
- Modify: `plugins/agent-governor/hooks/register.ts`
- Modify: `plugins/agent-governor/src/state.ts` (add `ledger`, `pending`)
- Create: `plugins/agent-governor/src/incidents.ts`
- Test: `plugins/agent-governor/tests/pause.test.ts`

**Interfaces:**
- Consumes: Tasks 6.1–6.3.
- Produces: `runtime.ledger: Ledger`, `runtime.pending: Map<string, Trigger>`, `runtime.incidents: IncidentRecord[]` (exported from `src/state.ts` next to `state`); `redraw($)` helper in `register.ts`; `type IncidentRecord = { at: string; agent: string; trigger: Trigger; verdict: Verdict; decision: Decision }`; `INCIDENT_FILE = '.superpowers/runs/incidents.jsonl'`; `summarizeCall(e): { summary: string; cmd?: string; file?: string }`.

- [ ] **Step 1: Write the failing test**

```typescript
import { describe, expect, test } from 'claude-code/testing'

const spawn = (description: string) => ({
  tool_use_id: 'tu', prompt: 'p', description, subagentType: 'implementer',
  provider: { plugin: 'engine', tier: 'core' }, parentModel: 'claude-opus-5-5',
})

describe('pause on loop', () => {
  test('4th identical command pauses the agent and asks Matej; Stop denies', async ($, on) => {
    on('agent.spawn', async (_$, e) => ({ model: e.model ?? 'sonnet', agentId: 'a1' }))
    on('tool.call', async () => ({ result: 'ok' }))
    on('model.complete', async () => ({ value: '{"creep": true, "kind": "loop", "evidence": "same command", "recommendation": "stop"}' }))
    let asked = ''
    on('ui.ask', async (_$, e) => { asked = String((e as { question: string }).question); return { value: 'Stop: return partial result' } })
    await $.agent.spawn(spawn('implementer·T1') as never)
    const call = () => $.tool.call({ tool: 'Bash', command: 'bun test', agentId: 'a1' } as never)
    for (let i = 0; i < 3; i++) expect(await call()).toMatchObject({ result: 'ok' })
    const fourth = await call()
    expect(asked).toContain('implementer·T1 paused — loop')
    expect(fourth).toMatchObject({ deny: expect.stringContaining('STOP') })
    expect(await call()).toMatchObject({ deny: expect.stringContaining('STOP') })
  })
})
```
(If `claude plugin test` reports that `model.complete`/`ui.ask` bottom hooks must return a different shape, use the shape it names in its error — the testing kit reports the expected result type of a bottom hook.)

- [ ] **Step 2: Run to verify it fails**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor`
Expected: FAIL (fourth call returns `{ result: 'ok' }`).

- [ ] **Step 3: Extend `src/state.ts`**

Add to `state.ts`:
```typescript
import { Ledger } from './ledger.ts'
import type { Trigger } from './watchdog.ts'
import type { IncidentRecord } from './incidents.ts'

export const runtime = {
  ledger: new Ledger(),
  pending: new Map<string, Trigger>(),
  incidents: [] as IncidentRecord[],
}
```

- [ ] **Step 4: Write `src/incidents.ts`**

```typescript
import type { Decision } from './decide.ts'
import type { Verdict } from './manager.ts'
import type { Trigger } from './watchdog.ts'

export const INCIDENT_FILE = '.superpowers/runs/incidents.jsonl'

export type IncidentRecord = { at: string; agent: string; trigger: Trigger; verdict: Verdict; decision: Decision }

type Fs = { exists: (p: string) => Promise<boolean>; read: (p: string) => Promise<string>; write: (p: string, t: string) => Promise<void> }

export async function appendIncident(fs: Fs, rec: IncidentRecord): Promise<void> {
  const prev = (await fs.exists(INCIDENT_FILE)) ? await fs.read(INCIDENT_FILE) : ''
  await fs.write(INCIDENT_FILE, `${prev}${JSON.stringify(rec)}\n`)
}

export function summarizeCall(e: Record<string, unknown>): { summary: string; cmd?: string; file?: string } {
  const tool = String(e.tool)
  if (tool === 'Bash') return { summary: `Bash: ${String(e.command).slice(0, 140)}`, cmd: String(e.command) }
  if (tool === 'Edit' || tool === 'Write' || tool === 'MultiEdit' || tool === 'NotebookEdit') {
    const file = String(e.file_path ?? e.notebook_path ?? '')
    return { summary: `${tool}: ${file}`, file }
  }
  const arg = e.file_path ?? e.pattern ?? e.path ?? e.skill ?? ''
  return { summary: `${tool}: ${String(arg).slice(0, 140)}` }
}
```

- [ ] **Step 5: Update `hooks/register.ts`**

Replace the `agent.spawn` and `tool.call` hooks and add `turn.step`:
```typescript
import type { On } from 'claude-code'
import { applyDecision, mapAnswer, OPTIONS, questionText, serial } from '../src/decide.ts'
import { COMMIT_DENY, RALPH_DENY, STOP_DENY, isCommitCommand, isRalphSkill, ralphArgsProblem, toRepoPath } from '../src/guards.ts'
import { appendIncident, summarizeCall } from '../src/incidents.ts'
import { assess, buildPacket } from '../src/manager.ts'
import { parseAgentName } from '../src/names.ts'
import { allowedPaths, spawnDecision } from '../src/phase.ts'
import { ROSTER } from '../src/roster.ts'
import { loadHeader, runtime, state } from '../src/state.ts'
import { evaluateCall, evaluateStep, type Trigger } from '../src/watchdog.ts'
import type { AgentStats } from '../src/ledger.ts'

type Api = Parameters<Parameters<On>[2]>[0]

function redraw($: Api): void {
  try { $.ui.invalidate('ui.render') } catch { /* no surface (tests, -p) */ }
}

async function handleIncident($: Api, s: AgentStats, t: Trigger): Promise<{ deny: string } | null> {
  return serial(async () => {
    s.state = 'paused'
    redraw($)
    const h = state.header
    const brief = { goal: h ? `${h.name}: task ${s.task}` : s.task, allowed: allowedPaths(h, s.task), budget: s.budgetTokens }
    const verdict = await assess((r) => $.model.complete(r), buildPacket(s, t, brief), t)
    const answer = await $.ui.ask(questionText(s, t, verdict), { header: 'Supervisor', options: OPTIONS })
    const decision = mapAnswer(answer)
    const rec = { at: new Date().toISOString(), agent: `${s.role}·${s.task}`, trigger: t, verdict, decision }
    runtime.incidents = [...runtime.incidents, rec].slice(-20)
    try { await appendIncident($.fs, rec) } catch { /* log file is best effort */ }
    const out = applyDecision(s, decision)
    redraw($)
    return out
  })
}

export function register(on: On): void {
  on('session.start', async ($, e, next) => {
    await loadHeader($)
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    if (e.origin.kind === 'composer' && /^\/ralph-loop\b/.test(e.text.trim())) state.ralphToken = true
    return next(e)
  })

  on('command.run', async ($, e, next) => {
    if (/ralph-loop/.test(e.command)) {
      const problem = ralphArgsProblem(e.args)
      if (problem) return { text: problem }
      state.ralphToken = true
    }
    return next(e)
  })

  on('agent.spawn', async ($, e, next) => {
    await loadHeader($)
    const decision = spawnDecision(state.header, e.description, runtime.ledger.phaseTokens)
    if (!decision.allow) return { deny: decision.reason }
    const id = parseAgentName(e.description)
    const spec = id ? ROSTER[id.role] : undefined
    const res = await next(spec ? { ...e, model: spec.model } : e)
    if (res.agentId) runtime.ledger.register(res.agentId, id?.role ?? e.subagentType, id?.task ?? '-', res.model ?? '?', spec)
    redraw($)
    return res
  })

  on('turn.step', async function* ($, e, next) {
    const res = yield* next(e)
    if (e.agentId) {
      const s = runtime.ledger.recordStep(e.agentId, res.usage, res.answer)
      const t = evaluateStep(s, runtime.ledger.phaseTokens, state.header?.budget_tokens ?? null)
      const canWrite = ROSTER[s.role]?.canWrite ?? true
      if (t && !(t.kind === 'stall' && !canWrite)) runtime.pending.set(e.agentId, t)
      redraw($)
    }
    return res
  })

  on('tool.call', async ($, e, next) => {
    const input = e as unknown as Record<string, unknown>
    if (e.tool === 'Skill' && isRalphSkill(String(input.skill ?? ''))) {
      if (e.agentId || !state.ralphToken) return { deny: RALPH_DENY }
      state.ralphToken = false
    }
    if (!e.agentId) return next(e)
    if (e.tool === 'Bash' && isCommitCommand(String(input.command ?? ''))) return { deny: COMMIT_DENY }

    const s = runtime.ledger.ensure(e.agentId)
    if (s.state === 'stopped') return { deny: STOP_DENY }
    const call = summarizeCall(input)
    const file = call.file ? toRepoPath(call.file, state.cwd) : undefined
    runtime.ledger.recordCall(e.agentId, call.summary, call.cmd, file)
    const t = runtime.pending.get(e.agentId) ?? evaluateCall(s, { cmd: call.cmd, file }, allowedPaths(state.header, s.task))
    if (t) {
      runtime.pending.delete(e.agentId)
      const out = await handleIncident($, s, t)
      if (out) return out
    }
    return next(e)
  })
}
```

- [ ] **Step 6: Run all mod tests and validate**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor && claude plugin validate --strict packs/agent-governance/plugins/agent-governor`
Expected: all PASS; validate lists hooks incl. `turn.step` and calls incl. `model.complete`, `ui.ask`, `ui.invalidate`, `fs.write`.

- [ ] **Step 7: Live check**

Run: `bash packs/agent-governance/install.sh && claude plugin marketplace add ~/projects/claude-setup && claude plugin install agent-governor@claude-setup`
Then in `/tmp/hello-run` session: `Spawn agent "implementer·T1": run "echo SAME" five times, one Bash call each.` (no phase file present → unmanaged role still tracked).
Expected: on the 4th call a Supervisor dialog appears; choosing "Stop: return partial result" ends the agent with a report; `/tmp/hello-run/.superpowers/runs/incidents.jsonl` has one line.

### Phase 6 gate

- [ ] `security-reviewer·P6` and `code-reviewer·P6` over `git diff <phase-5-commit> -- packs/agent-governance/plugins` (dispatched with those labels); blocking findings fixed.
- [ ] Matej accepts (he has seen the live dialog in Step 7).
- [ ] Commit:
```bash
git add packs/agent-governance/plugins/agent-governor
git commit -m "feat(governance): manager watchdog and incidents"
```
- [ ] Vault line: `- 2026-10-08 — agent governance phase 6: watchdog triggers, opus manager on ≤3k packet, pause dialog`.

---

## Phase 7 — Observability and UX mods

References: `packs/agent-governance/docs/references/agents-pane.jpg`, `packs/agent-governance/docs/references/files-pane.png`. Spec section 18.

UI code inside the mod follows Atomic Design: `src/ui/atoms/` (one file per atom), `src/ui/molecules/`, `src/ui/organisms/`; imports only downward (atoms import nothing from `src/ui`, molecules import atoms, organisms import molecules and atoms); all data comes from pure view models in `src/models/`, which carry the tests. UI functions take the element table `E` (`$.ui.resolve(e)`) as their first argument.

### Task 7.1: Cost table, task reducer, ledger extension

**Files:**
- Create: `plugins/agent-governor/src/cost.ts`
- Create: `plugins/agent-governor/src/models/tasks.ts`
- Modify: `plugins/agent-governor/src/ledger.ts`
- Test: `plugins/agent-governor/tests/cost-tasks.test.ts`

**Interfaces:**
- Consumes: `Usage`, `Ledger`, `AgentStats` (Task 6.1).
- Produces:
  - `type Price = { input: number; output: number; cacheRead: number; cacheWrite: number }` (USD per million tokens); `PRICES: Record<'opus' | 'sonnet' | 'haiku' | 'fable', Price>`; `family(model: string): keyof typeof PRICES`; `costOf(model: string, u: Usage, prices?: Record<string, Price>): number`; `fmtCost(usd: number): string` (`≈$0.25`); `fmtTokens(n: number): string` (`254k`, `4.6M`); `fmtElapsed(ms: number): string` (`0:28`, `1:02:05`).
  - `type TaskItem = { id: string; subject: string; status: 'pending' | 'in_progress' | 'completed'; active?: string }`; `type TaskList = { items: TaskItem[] }`; `emptyTasks(): TaskList`; `taskReducer(list: TaskList, tool: string, input: Record<string, unknown>): TaskList`; `progress(list: TaskList): { done: number; total: number; current: string }`.
  - `AgentStats` gains `effort: string`, `startedAt: number`, `endedAt: number | null`, `cost: number`, `tasks: TaskList`; `Ledger` gains constructor `(now = () => Date.now())`, `recordStep(id, usage: (Usage & { model?: string }) | null, answer)` adds cost, `recordTask(id, tool, input)`, `finish(id, status: 'done' | 'stopped')`, `totals(): { tokens: number; cost: number; startedAt: number | null }`.

- [ ] **Step 1: Fill the price table**

Invoke the `claude-api` skill and read its pricing reference. Copy the list prices (USD per million tokens) for the current Opus, Sonnet, Haiku and Fable models — input, output, cache read, 1-hour cache write — into `PRICES` in Step 3. Write the model ids and the date you read them in a comment above the table.

- [ ] **Step 2: Write the failing test**

```typescript
import { describe, expect, test } from 'claude-code/testing'
import { costOf, family, fmtCost, fmtElapsed, fmtTokens } from '../src/cost.ts'
import { emptyTasks, progress, taskReducer } from '../src/models/tasks.ts'
import { Ledger } from '../src/ledger.ts'
import { ROSTER } from '../src/roster.ts'

const P = { opus: { input: 10, output: 50, cacheRead: 1, cacheWrite: 20 } }

describe('cost', () => {
  test('family from model id', () => {
    expect(family('claude-opus-5-5')).toBe('opus')
    expect(family('claude-haiku-4-5-20251001')).toBe('haiku')
    expect(family('sonnet')).toBe('sonnet')
  })
  test('prices each usage kind separately', () => {
    const u = { input_tokens: 1_000_000, output_tokens: 1_000_000, cache_read_input_tokens: 1_000_000, cache_creation_input_tokens: 1_000_000 }
    expect(costOf('claude-opus-5-5', u, P)).toBe(81)
  })
  test('formats', () => {
    expect(fmtCost(0.254)).toBe('≈$0.25')
    expect(fmtTokens(254_000)).toBe('254k')
    expect(fmtTokens(4_600_000)).toBe('4.6M')
    expect(fmtElapsed(28_000)).toBe('0:28')
    expect(fmtElapsed(3_725_000)).toBe('1:02:05')
  })
})

describe('tasks', () => {
  test('TaskCreate / TaskUpdate', () => {
    let l = emptyTasks()
    l = taskReducer(l, 'TaskCreate', { subject: 'Hero copy', activeForm: 'Writing hero copy' })
    l = taskReducer(l, 'TaskCreate', { subject: 'CTA' })
    l = taskReducer(l, 'TaskUpdate', { taskId: '1', status: 'completed' })
    l = taskReducer(l, 'TaskUpdate', { taskId: '2', status: 'in_progress' })
    expect(progress(l)).toEqual({ done: 1, total: 2, current: 'CTA' })
  })
  test('TodoWrite replaces the list', () => {
    const l = taskReducer(emptyTasks(), 'TodoWrite', { todos: [
      { content: 'A', status: 'completed' }, { content: 'B', status: 'in_progress', activeForm: 'Doing B' }, { content: 'C', status: 'pending' },
    ] })
    expect(progress(l)).toEqual({ done: 1, total: 3, current: 'Doing B' })
  })
  test('unknown tools leave the list unchanged', () => {
    const l = emptyTasks()
    expect(taskReducer(l, 'Read', {})).toBe(l)
  })
})

describe('ledger extension', () => {
  test('cost, tasks, finish, totals', () => {
    let t = 1000
    const l = new Ledger(() => t)
    l.register('a1', 'implementer', 'T1', 'claude-sonnet-5-5', ROSTER.implementer)
    l.recordStep('a1', { model: 'claude-sonnet-5-5', input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 1000, cache_creation_input_tokens: 0 }, '')
    l.recordTask('a1', 'TaskCreate', { subject: 'x' })
    t = 5000
    l.finish('a1', 'done')
    const s = l.ensure('a1')
    expect(s.cost > 0).toBe(true)
    expect(s.tasks.items.length).toBe(1)
    expect([s.state, s.startedAt, s.endedAt, s.effort]).toEqual(['done', 1000, 5000, 'medium'])
    expect(l.totals().tokens).toBe(1000)
  })
})
```

- [ ] **Step 3: Run to verify it fails**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor`
Expected: FAIL (cannot resolve `../src/cost.ts`).

- [ ] **Step 4: Write `src/cost.ts`**

```typescript
import type { Usage } from './ledger.ts'

export type Price = { input: number; output: number; cacheRead: number; cacheWrite: number }

// List prices, USD per million tokens, copied from the claude-api skill pricing reference
// (model ids and date: see Step 1 of Task 7.1).
export const PRICES: Record<'opus' | 'sonnet' | 'haiku' | 'fable', Price> = {
  opus: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  sonnet: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  haiku: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  fable: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
}

export function family(model: string): keyof typeof PRICES {
  for (const f of ['opus', 'sonnet', 'haiku', 'fable'] as const) if (model.includes(f)) return f
  return 'sonnet'
}

export function costOf(model: string, u: Usage, prices: Record<string, Price> = PRICES): number {
  const p = prices[family(model)]
  if (!p) return 0
  return (u.input_tokens * p.input + u.output_tokens * p.output + u.cache_read_input_tokens * p.cacheRead + u.cache_creation_input_tokens * p.cacheWrite) / 1_000_000
}

export function fmtCost(usd: number): string {
  return `≈$${usd.toFixed(2)}`
}

export function fmtTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`
  return String(n)
}

export function fmtElapsed(ms: number): string {
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}
```
Replace every `0` in `PRICES` with the values from Step 1 (the cost test uses its own table and does not depend on them).

- [ ] **Step 5: Write `src/models/tasks.ts`**

```typescript
export type TaskItem = { id: string; subject: string; status: 'pending' | 'in_progress' | 'completed'; active?: string }
export type TaskList = { items: TaskItem[] }

export function emptyTasks(): TaskList {
  return { items: [] }
}

const STATUS = new Set(['pending', 'in_progress', 'completed'])

export function taskReducer(list: TaskList, tool: string, input: Record<string, unknown>): TaskList {
  if (tool === 'TaskCreate') {
    const id = String(list.items.length + 1)
    const item: TaskItem = { id, subject: String(input.subject ?? input.description ?? `Task ${id}`), status: 'pending' }
    if (typeof input.activeForm === 'string') item.active = input.activeForm
    return { items: [...list.items, item] }
  }
  if (tool === 'TaskUpdate') {
    const id = String(input.taskId ?? input.id ?? '')
    return {
      items: list.items.map((t) => (t.id === id
        ? { ...t, status: STATUS.has(String(input.status)) ? (input.status as TaskItem['status']) : t.status, subject: typeof input.subject === 'string' ? input.subject : t.subject }
        : t)),
    }
  }
  if (tool === 'TodoWrite' && Array.isArray(input.todos)) {
    return {
      items: (input.todos as Array<Record<string, unknown>>).map((t, i) => ({
        id: String(i + 1),
        subject: String(t.content ?? t.subject ?? ''),
        status: STATUS.has(String(t.status)) ? (t.status as TaskItem['status']) : 'pending',
        ...(typeof t.activeForm === 'string' ? { active: t.activeForm } : {}),
      })),
    }
  }
  return list
}

export function progress(list: TaskList): { done: number; total: number; current: string } {
  const done = list.items.filter((t) => t.status === 'completed').length
  const cur = list.items.find((t) => t.status === 'in_progress') ?? list.items.find((t) => t.status === 'pending')
  return { done, total: list.items.length, current: cur ? (cur.status === 'in_progress' && cur.active ? cur.active : cur.subject) : '' }
}
```
If spike S5 recorded different TaskCreate/TaskUpdate field names, add them to the `??` chains above.

- [ ] **Step 6: Extend `src/ledger.ts`**

Add imports at the top:
```typescript
import { costOf } from './cost.ts'
import { emptyTasks, taskReducer, type TaskList } from './models/tasks.ts'
```
Add fields to `AgentStats`:
```typescript
  effort: string
  startedAt: number
  endedAt: number | null
  cost: number
  tasks: TaskList
```
Replace the class header, `register` object literal and `recordStep`, and add the new methods:
```typescript
export class Ledger {
  agents = new Map<string, AgentStats>()
  phaseTokens = 0
  constructor(private now: () => number = () => Date.now()) {}

  register(id: string, role: string, task: string, model: string, spec: RoleSpec | undefined): AgentStats {
    const s = spec ?? DEFAULT_SPEC
    const stats: AgentStats = {
      id, role, task, model, state: 'running', turns: 0, tokens: 0, context: 0,
      maxTurns: s.maxTurns, budgetTokens: s.budgetTokens, filesWritten: [], lastCalls: [],
      cmdCounts: {}, lastWriteTurn: 0, lastAnswer: '', fired: [],
      effort: s.effort, startedAt: this.now(), endedAt: null, cost: 0, tasks: emptyTasks(),
    }
    this.agents.set(id, stats)
    return stats
  }

  recordStep(id: string, usage: (Usage & { model?: string }) | null, answer: string): AgentStats {
    const s = this.ensure(id)
    s.turns += 1
    if (answer) s.lastAnswer = answer
    if (usage) {
      const ctx = usage.input_tokens + usage.cache_read_input_tokens + usage.cache_creation_input_tokens
      const total = ctx + usage.output_tokens
      s.tokens += total
      s.context = ctx
      s.cost += costOf(usage.model ?? s.model, usage)
      this.phaseTokens += total
    }
    return s
  }

  recordTask(id: string, tool: string, input: Record<string, unknown>): AgentStats {
    const s = this.ensure(id)
    s.tasks = taskReducer(s.tasks, tool, input)
    return s
  }

  finish(id: string, status: 'done' | 'stopped'): void {
    const s = this.agents.get(id)
    if (!s || s.endedAt !== null) return
    s.state = status
    s.endedAt = this.now()
  }

  totals(): { tokens: number; cost: number; startedAt: number | null } {
    const all = this.list()
    return {
      tokens: all.reduce((n, s) => n + s.tokens, 0),
      cost: all.reduce((n, s) => n + s.cost, 0),
      startedAt: all.length ? Math.min(...all.map((s) => s.startedAt)) : null,
    }
  }
```
(`ensure`, `recordCall`, `list` stay as in Task 6.1.)

- [ ] **Step 7: Run all mod tests**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor`
Expected: PASS (new tests and all Phase 5–6 tests).

### Task 7.2: Atoms and molecules

**Files:**
- Create: `plugins/agent-governor/src/ui/kit.ts`
- Create: `plugins/agent-governor/src/ui/atoms/{Bar,Chip,StatCard,Sprite,colors}.ts`
- Create: `plugins/agent-governor/src/ui/molecules/{AgentRow,FileRow,Legend}.ts`
- Create: `packs/agent-governance/tests/ui-boundaries.test.ts`
- Test: `plugins/agent-governor/tests/ui-atoms.test.ts`

**Interfaces:**
- Consumes: `fmt*` (Task 7.1).
- Produces:
  - `type Kit = Record<string, (props: Record<string, unknown>) => unknown>`; `type Surface = 'terminal' | 'desktop' | string`
  - `Bar(E, ratio: number, width: number, color: string)`; `Chip(E, label: string, color: string)`; `StatCard(E, label: string, value: string)`; `Sprite(E, role: string, surface: Surface, key: string)`; `spriteCells(role: string): string` (base64, 4 × 2 cells); `ROLE_COLORS: Record<string, number>`
  - `type AgentCard = { name: string; title: string; role: string; weight: string; weightColor: string; model: string; effort: string; steps: string; ctx: string; tokens: string; cost: string; elapsed: string; ratio: number; status: 'running' | 'paused' | 'stopped' | 'done' }`; `AgentRow(E, a: AgentCard, columns: number, surface: Surface)`
  - `type FileRowData = { name: string; dir: string; kind: 'file' | 'dir' | 'other'; size?: string; touched?: 'read' | 'edited'; uncommitted?: boolean; depth: number; expanded?: boolean }`; `FileRow(E, f: FileRowData, onPress?: () => void)`
  - `Legend(E)`

- [ ] **Step 1: Write the failing tests**

`tests/ui-atoms.test.ts`:
```typescript
import { describe, expect, test } from 'claude-code/testing'
import { spriteCells, ROLE_COLORS } from '../src/ui/atoms/Sprite.ts'
import { Bar } from '../src/ui/atoms/Bar.ts'

const E = new Proxy({}, { get: (_t, name) => (props: Record<string, unknown>) => ({ type: String(name), props }) }) as never

describe('atoms', () => {
  test('sprite is 4x2 cells of u32 triplets', () => {
    const bytes = Uint8Array.fromBase64(spriteCells('implementer'))
    expect(bytes.length).toBe(4 * 2 * 3 * 4)
  })
  test('every roster role has a color', () => {
    for (const r of ['implementer', 'spec-reviewer', 'fixer', 'code-reviewer', 'security-reviewer', 'designer', 'motion-designer']) expect(typeof ROLE_COLORS[r]).toBe('number')
  })
  test('bar fills proportionally', () => {
    const tree = JSON.stringify(Bar(E, 0.5, 10, 'green'))
    expect(tree).toContain('━━━━━')
  })
})
```
`packs/agent-governance/tests/ui-boundaries.test.ts`:
```typescript
import { expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const ui = new URL('../plugins/agent-governor/src/ui/', import.meta.url).pathname
const LEVEL: Record<string, number> = { atoms: 0, molecules: 1, organisms: 2 }

test('ui imports only go downward (atomic design)', () => {
  for (const level of Object.keys(LEVEL)) {
    for (const f of readdirSync(join(ui, level))) {
      const src = readFileSync(join(ui, level, f), 'utf8')
      for (const m of src.matchAll(/from '\.\.\/(atoms|molecules|organisms)\//g)) {
        expect(LEVEL[m[1]] < LEVEL[level]).toBe(true)
      }
      expect(src).not.toMatch(/from '\.\.\/\.\.\/(state|ledger)\.ts'/)
    }
  }
})
```

- [ ] **Step 2: Run to verify they fail**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor; bun test packs/agent-governance/tests/ui-boundaries.test.ts`
Expected: FAIL (modules / directories missing).

- [ ] **Step 3: Write `src/ui/kit.ts` and atoms**

`src/ui/kit.ts`:
```typescript
export type Kit = Record<string, (props: Record<string, unknown>) => unknown>
export type Surface = 'terminal' | 'desktop' | string
```
`src/ui/atoms/Bar.ts`:
```typescript
import type { Kit } from '../kit.ts'

export function Bar(E: Kit, ratio: number, width: number, color: string) {
  const n = Math.max(0, Math.min(width, Math.round(ratio * width)))
  return E.Text({ children: [E.Text({ color, children: '━'.repeat(n) }), E.Text({ dimColor: true, children: '━'.repeat(width - n) })] })
}
```
`src/ui/atoms/Chip.ts`:
```typescript
import type { Kit } from '../kit.ts'

export function Chip(E: Kit, label: string, color: string) {
  return E.Text({ color, inverse: true, children: ` ${label} ` })
}
```
`src/ui/atoms/StatCard.ts`:
```typescript
import type { Kit } from '../kit.ts'

export function StatCard(E: Kit, label: string, value: string) {
  return E.Box({
    borderStyle: 'round', paddingX: 1, flexDirection: 'column', flexGrow: 1,
    children: [E.Text({ dimColor: true, children: label }), E.Text({ bold: true, children: value })],
  })
}
```
`src/ui/atoms/Sprite.ts`:
```typescript
import type { Kit, Surface } from '../kit.ts'

export const ROLE_COLORS: Record<string, number> = {
  planner: 0x9b7bd4, explorer: 0x8a8f98, implementer: 0x3fb950, 'spec-reviewer': 0x58a6ff,
  fixer: 0xd29922, simplifier: 0x56d4dd, 'code-reviewer': 0x1f6feb, 'security-reviewer': 0xf85149,
  'test-analyst': 0xa371f7, 'failure-hunter': 0xdb6d28, designer: 0xf778ba, 'motion-designer': 0xff9bce,
  'design-reviewer': 0xbf4b8a, workflow: 0x8a8f98,
}
const DEFAULT = 0x01000000
const EYE = 0x161b22
// 4x4 pixels; '#' body, 'o' eye, '.' empty. Two pixel rows per terminal row via '▀' (fg = top, bg = bottom).
const MAP = ['.##.', '#oo#', '####', '#..#']

export function spriteCells(role: string): string {
  const body = ROLE_COLORS[role] ?? ROLE_COLORS.workflow
  const px = (c: string) => (c === '#' ? body : c === 'o' ? EYE : DEFAULT)
  const words: number[] = []
  for (let row = 0; row < 4; row += 2) {
    for (let col = 0; col < 4; col++) words.push(0x2580, px(MAP[row][col]), px(MAP[row + 1][col]))
  }
  return new Uint8Array(Uint32Array.from(words).buffer).toBase64()
}

export function Sprite(E: Kit, role: string, surface: Surface, key: string) {
  if (surface === 'terminal' && E.Raster) return E.Raster({ key, columns: 4, rows: 2, cells: spriteCells(role) })
  return E.Text({ color: `#${(ROLE_COLORS[role] ?? ROLE_COLORS.workflow).toString(16).padStart(6, '0')}`, children: '◆' })
}
```
`key` must be unique per tree; AgentRow passes `sprite-<agent name>`.

- [ ] **Step 4: Write molecules**

`src/ui/molecules/AgentRow.ts`:
```typescript
import { Bar } from '../atoms/Bar.ts'
import { Sprite } from '../atoms/Sprite.ts'
import type { Kit, Surface } from '../kit.ts'

export type AgentCard = {
  name: string; title: string; role: string; weight: string; weightColor: string; model: string; effort: string
  steps: string; ctx: string; tokens: string; cost: string; elapsed: string; ratio: number
  status: 'running' | 'paused' | 'stopped' | 'done'
}

const MARK = { running: ['●', 'green'], paused: ['⏸', 'yellow'], stopped: ['✕', 'red'], done: ['✓', 'green'] } as const

export function AgentRow(E: Kit, a: AgentCard, columns: number, surface: Surface) {
  const [glyph, glyphColor] = MARK[a.status]
  const width = Math.max(10, columns - 8)
  const right = `ctx ${a.ctx} · ${a.tokens} ${a.cost} ${a.elapsed}`
  return E.Box({
    key: a.name, flexDirection: 'row', gap: 1, marginBottom: 1,
    children: [
      E.Box({ children: [Sprite(E, a.role, surface, `sprite-${a.name}`)] }),
      E.Box({
        flexDirection: 'column', flexGrow: 1,
        children: [
          E.Box({ justifyContent: 'space-between', children: [E.Text({ bold: true, children: a.title }), E.Text({ color: glyphColor, children: glyph })] }),
          E.Text({ children: [E.Text({ color: a.weightColor, children: a.weight }), E.Text({ dimColor: true, children: ` ${a.model} · ${a.effort}` })] }),
          E.Box({ justifyContent: 'space-between', children: [E.Text({ children: a.steps }), E.Text({ dimColor: true, children: right })] }),
          Bar(E, a.ratio, width, a.weightColor),
        ],
      }),
    ],
  })
}
```
`src/ui/molecules/FileRow.ts`:
```typescript
import { Chip } from '../atoms/Chip.ts'
import { TOUCH_COLOR } from '../atoms/colors.ts'
import type { Kit } from '../kit.ts'

export type FileRowData = {
  name: string; dir: string; kind: 'file' | 'dir' | 'other'; size?: string
  touched?: 'read' | 'edited'; uncommitted?: boolean; depth: number; expanded?: boolean
}

export function FileRow(E: Kit, f: FileRowData, onPress?: () => void) {
  const icon = f.kind === 'dir' ? (f.expanded ? '▾ 🗀' : '▸ 🗀') : '  ·'
  const label = E.Text({ children: `${'  '.repeat(f.depth)}${icon} ${f.name}` })
  const chips = [
    f.touched ? Chip(E, f.touched === 'read' ? 'Reading' : 'Edited', TOUCH_COLOR[f.touched]) : null,
    f.uncommitted ? E.Text({ color: TOUCH_COLOR.uncommitted, children: '●' }) : null,
    f.size ? E.Text({ dimColor: true, children: f.size }) : null,
  ].filter(Boolean)
  const row = E.Box({ justifyContent: 'space-between', children: [label, E.Box({ gap: 1, children: chips })] })
  return onPress ? E.Button({ key: `file-${f.dir}/${f.name}`, plain: true, label: '', onPress, children: [row] }) : row
}
```
`src/ui/molecules/Legend.ts`:
```typescript
import { TOUCH_COLOR } from '../atoms/colors.ts'
import type { Kit } from '../kit.ts'

export function Legend(E: Kit) {
  return E.Box({
    gap: 2,
    children: [
      E.Text({ color: TOUCH_COLOR.read, children: '● Claude read' }),
      E.Text({ color: TOUCH_COLOR.edited, children: '● Claude edited' }),
      E.Text({ color: TOUCH_COLOR.uncommitted, children: '● Not committed' }),
    ],
  })
}
```
`src/ui/atoms/colors.ts`:
```typescript
export const TOUCH_COLOR = { read: '#b392f0', edited: '#f0883e', uncommitted: '#e3c379' } as const
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor && bun test packs/agent-governance/tests/ui-boundaries.test.ts`
Expected: PASS.

### Task 7.3: Agents pane (workflow + TEAM)

**Files:**
- Create: `plugins/agent-governor/src/models/agents.ts`
- Create: `plugins/agent-governor/src/ui/organisms/AgentsPane.ts`
- Modify: `plugins/agent-governor/src/phase.ts` (optional `task_titles`)
- Modify: `plugins/agent-governor/hooks/register.ts`
- Test: `plugins/agent-governor/tests/agents-pane.test.ts`

**Interfaces:**
- Consumes: Tasks 7.1–7.2, `runtime`, `state`, `ROSTER`.
- Produces: `PhaseHeader.task_titles?: Record<string, string>`; `type PlannedCard = { label: string; weight: string; weightColor: string; model: string; effort: string; after: string }`; `type AgentsModel = { title: string; cards: { cost: string; tokens: string; time: string }; running: AgentCard[]; finished: AgentCard[]; planned: PlannedCard[]; incidents: string[] }`; `WEIGHT: Record<string, [string, string]>`; `agentsModel(input: { agents: AgentStats[]; header: PhaseHeader | null; now: number; window: number; incidents: string[] }): AgentsModel`; `AgentsPane(E, m: AgentsModel, columns: number, surface: Surface, dashboardUrl: string)`; pane id `agent-board`, command `/agents-board`; `DASHBOARD_URL`.

- [ ] **Step 1: Check the agents-observe dashboard URL**

Run: `curl -sL https://raw.githubusercontent.com/simple10/agents-observe/main/README.md | grep -oE "http://localhost:[0-9]+" | sort -u`
Use the printed dashboard URL as `DASHBOARD_URL` in Step 5.

- [ ] **Step 2: Write the failing test**

```typescript
import { describe, expect, test } from 'claude-code/testing'
import { Ledger } from '../src/ledger.ts'
import { agentsModel } from '../src/models/agents.ts'
import { ROSTER } from '../src/roster.ts'
import type { PhaseHeader } from '../src/phase.ts'

const H: PhaseHeader = {
  plan: 'p', phase: 4, name: 'Launch kit', tasks: [1, 2, 3], budget_tokens: 1e7, role_budgets: {}, fix_rounds_max: 2,
  gate: ['code-reviewer'], allowed_paths: {}, verify_cmd: 'true', approved_by_matej: true,
  task_titles: { '1': 'Research competitor launches', '2': 'Design the launch graphics', '3': 'Build the landing page' },
}

describe('agentsModel', () => {
  test('groups running / finished / planned with the reference fields', () => {
    let now = 0
    const l = new Ledger(() => now)
    l.register('a1', 'implementer', 'T3', 'claude-opus-5-5', ROSTER.implementer)
    l.recordTask('a1', 'TodoWrite', { todos: [
      { content: 'a', status: 'completed' }, { content: 'b', status: 'completed' }, { content: 'c', status: 'completed' },
      { content: 'Hero copy', status: 'in_progress' }, { content: 'e', status: 'pending' },
    ] })
    l.register('a2', 'designer', 'T2', 'claude-opus-5-5', ROSTER.designer)
    now = 18_000
    l.finish('a2', 'done')
    now = 27_000
    const m = agentsModel({ agents: l.list(), header: H, now, window: 1_000_000, incidents: [] })
    expect(m.title).toBe('Launch kit')
    expect(m.running[0]).toMatchObject({ title: 'Build the landing page', steps: '3/5 · Hero copy', weight: 'medium', elapsed: '0:27' })
    expect(m.finished[0]).toMatchObject({ title: 'Design the launch graphics', status: 'done', elapsed: '0:18' })
    expect(m.planned.map((p) => p.label)).toEqual(['1. Research competitor launches', 'Gate: code-reviewer'])
    expect(m.planned[1].after).toBe('after 1, 2, 3')
    expect(m.cards.time).toBe('0:27')
  })
  test('no header, no agents → empty model', () => {
    const m = agentsModel({ agents: [], header: null, now: 0, window: 1, incidents: [] })
    expect([m.running.length, m.finished.length, m.planned.length]).toEqual([0, 0, 0])
  })
})

test('pane renders the reference layout', async ($) => {
  const view = await $.ui.mount({ surface: 'terminal', component: 'Pane', requestId: 'agent-board', props: { title: 'Agents', isFocused: false, bodyColumns: 72, placement: 'dock', scroll: { bodyRows: 40 }, view: {} } } as never)
  const text = JSON.stringify(view)
  expect(text).toContain('Cost')
  expect(text).toContain('Tokens')
  expect(text).toContain('Time')
})
```
(If `mount` rejects naming a missing or extra prop, adjust the props to what the error names.)

- [ ] **Step 3: Run to verify it fails**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor`
Expected: FAIL (cannot resolve `../src/models/agents.ts`).

- [ ] **Step 4: Write `src/models/agents.ts`**

Add to `PhaseHeader` in `src/phase.ts`: `task_titles?: Record<string, string>` (not in `REQUIRED`).
```typescript
import { fmtCost, fmtElapsed, fmtTokens } from '../cost.ts'
import type { AgentStats } from '../ledger.ts'
import type { PhaseHeader } from '../phase.ts'
import { ROSTER } from '../roster.ts'
import type { AgentCard } from '../ui/molecules/AgentRow.ts'
import { progress } from './tasks.ts'

export type PlannedCard = { label: string; weight: string; weightColor: string; model: string; effort: string; after: string }
export type AgentsModel = {
  title: string
  cards: { cost: string; tokens: string; time: string }
  running: AgentCard[]
  finished: AgentCard[]
  planned: PlannedCard[]
  incidents: string[]
}

export const WEIGHT: Record<string, [string, string]> = {
  low: ['light', '#3fb950'], medium: ['medium', '#58a6ff'], high: ['careful', '#d29922'], xhigh: ['heavy', '#f85149'], max: ['heavy', '#f85149'],
}

function titleOf(h: PhaseHeader | null, role: string, task: string): string {
  const n = task.startsWith('T') ? task.slice(1) : ''
  return (n && h?.task_titles?.[n]) || `${role}·${task}`
}

function card(s: AgentStats, h: PhaseHeader | null, now: number, window: number): AgentCard {
  const [weight, weightColor] = WEIGHT[s.effort] ?? WEIGHT.medium
  const p = progress(s.tasks)
  const ratio = p.total ? p.done / p.total : Math.min(1, s.turns / s.maxTurns)
  return {
    name: `${s.role}·${s.task}`,
    title: titleOf(h, s.role, s.task),
    role: s.role,
    weight,
    weightColor,
    model: s.model,
    effort: s.effort,
    steps: p.total ? `${p.done}/${p.total}${p.current ? ` · ${p.current}` : ''}` : `${s.turns}/${s.maxTurns} turns`,
    ctx: `${Math.round((s.context / window) * 100)}%`,
    tokens: fmtTokens(s.tokens),
    cost: fmtCost(s.cost),
    elapsed: fmtElapsed((s.endedAt ?? now) - s.startedAt),
    ratio: s.state === 'done' ? 1 : ratio,
    status: s.state,
  }
}

export function agentsModel(input: { agents: AgentStats[]; header: PhaseHeader | null; now: number; window: number; incidents: string[] }): AgentsModel {
  const { agents, header: h, now, window, incidents } = input
  const cards = agents.map((s) => card(s, h, now, window))
  const spawned = new Set(agents.map((s) => s.task))
  const planned: PlannedCard[] = []
  if (h) {
    for (const n of h.tasks) {
      if (spawned.has(`T${n}`)) continue
      const spec = ROSTER.implementer
      const [weight, weightColor] = WEIGHT[spec.effort]
      const prev = h.tasks.indexOf(n) > 0 ? `after ${h.tasks[h.tasks.indexOf(n) - 1]}` : 'first'
      planned.push({ label: `${n}. ${h.task_titles?.[String(n)] ?? `Task ${n}`}`, weight, weightColor, model: spec.model, effort: spec.effort, after: prev })
    }
    for (const role of h.gate) {
      if (spawned.has(`P${h.phase}`) && agents.some((s) => s.role === role)) continue
      const spec = ROSTER[role]
      if (!spec) continue
      const [weight, weightColor] = WEIGHT[spec.effort]
      planned.push({ label: `Gate: ${role}`, weight, weightColor, model: spec.model, effort: spec.effort, after: `after ${h.tasks.join(', ')}` })
    }
  }
  const startedAt = agents.length ? Math.min(...agents.map((s) => s.startedAt)) : now
  return {
    title: h?.name ?? 'Agents',
    cards: {
      cost: fmtCost(agents.reduce((n, s) => n + s.cost, 0)),
      tokens: fmtTokens(agents.reduce((n, s) => n + s.tokens, 0)),
      time: fmtElapsed(now - startedAt),
    },
    running: cards.filter((c) => c.status === 'running' || c.status === 'paused'),
    finished: cards.filter((c) => c.status === 'done' || c.status === 'stopped'),
    planned,
    incidents,
  }
}
```
Note: planned tasks use the implementer role because `/phase-run` starts every task with `implementer·T<n>`.

- [ ] **Step 5: Write `src/ui/organisms/AgentsPane.ts`**

```typescript
import { StatCard } from '../atoms/StatCard.ts'
import type { Kit, Surface } from '../kit.ts'
import { AgentRow } from '../molecules/AgentRow.ts'
import type { AgentsModel } from '../../models/agents.ts'

export function AgentsPane(E: Kit, m: AgentsModel, columns: number, surface: Surface, dashboardUrl: string) {
  const section = (label: string, n: number) => E.Text({ dimColor: true, children: `${label} · ${n}` })
  return E.Box({
    flexDirection: 'column',
    children: [
      E.Text({ bold: true, children: m.title }),
      E.Box({ gap: 1, children: [StatCard(E, 'Cost', m.cards.cost), StatCard(E, 'Tokens', m.cards.tokens), StatCard(E, 'Time', m.cards.time)] }),
      section('Running', m.running.length),
      ...m.running.map((a) => AgentRow(E, a, columns, surface)),
      section('Finished', m.finished.length),
      ...m.finished.map((a) => AgentRow(E, a, columns, surface)),
      section('Planned', m.planned.length),
      ...m.planned.map((p) => E.Box({
        key: `planned-${p.label}`, flexDirection: 'column', marginBottom: 1,
        children: [
          E.Box({ justifyContent: 'space-between', children: [E.Text({ bold: true, children: p.label }), E.Text({ dimColor: true, children: '◷' })] }),
          E.Text({ children: [E.Text({ color: p.weightColor, children: p.weight }), E.Text({ dimColor: true, children: ` ${p.model} · ${p.effort} · ${p.after}` })] }),
        ],
      })),
      ...m.incidents.map((i) => E.Text({ color: 'yellow', children: `! ${i}` })),
      E.Link({ href: dashboardUrl, label: 'agents-observe dashboard' }),
    ],
  })
}
```

- [ ] **Step 6: Wire the pane in `hooks/register.ts`**

Add imports:
```typescript
import { agentsModel } from '../src/models/agents.ts'
import { AgentsPane } from '../src/ui/organisms/AgentsPane.ts'

const DASHBOARD_URL = 'http://localhost:4981' // value from Task 7.3 Step 1
```
Add inside `register(on)`:
```typescript
  on('ui.render', { component: 'Pane', requestId: 'agent-board' }, async ($, e) => {
    for (const a of await $.agent.list()) {
      if (a.status === 'completed') runtime.ledger.finish(a.id, 'done')
      if (a.status === 'failed' || a.status === 'killed') runtime.ledger.finish(a.id, 'stopped')
    }
    const usage = await $.session.usage()
    const m = agentsModel({
      agents: runtime.ledger.list(), header: state.header, now: Date.now(),
      window: usage.context.window || 200_000,
      incidents: runtime.incidents.slice(-5).map((i) => `${i.agent} ${i.trigger.kind} → ${i.decision.kind}`),
    })
    return AgentsPane($.ui.resolve(e) as never, m, e.props.bodyColumns, e.surface, DASHBOARD_URL)
  })

  on('classic.SubagentStop', async ($, e, next) => {
    const id = String((e as { agent_id?: string }).agent_id ?? '')
    if (id) runtime.ledger.finish(id, 'done')
    redraw($)
    return next(e)
  })
```
In the `session.start` hook, before `return next(e)`:
```typescript
    await $.command.register({ name: 'agents-board', description: 'Open the Agents pane' })
    if (state.header?.approved_by_matej) await $.ui.open({ id: 'agent-board', title: 'Agents' })
```
Add a command hook:
```typescript
  on('command.run', { command: 'agents-board' }, async ($) => {
    await $.ui.open({ id: 'agent-board', title: 'Agents' })
    return {}
  })
```
In `agent.spawn`, after `runtime.ledger.register(...)`: `if (state.header?.approved_by_matej) await $.ui.open({ id: 'agent-board', title: 'Agents' })`.
In `tool.call`, for subagent calls (after `const s = runtime.ledger.ensure(e.agentId)`): `if (['TaskCreate', 'TaskUpdate', 'TodoWrite'].includes(e.tool)) runtime.ledger.recordTask(e.agentId, e.tool, input)`.
In `turn.step`, pass the usage as is (`res.usage` carries `model`).
Also add a 1-second ticker so elapsed time moves while the pane is open: in `session.start`, `$.clock.every(1000, () => redraw($))` (if `claude plugin validate` reports a different `every` signature, use the one it prints).

- [ ] **Step 7: Run tests and validate**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor && claude plugin validate --strict packs/agent-governance/plugins/agent-governor && bun test packs/agent-governance/tests`
Expected: PASS; validate lists `ui.render{component=Pane}`, `classic.SubagentStop`, calls `agent.list`, `session.usage`, `ui.open`, `command.register`, `clock.every`.

### Task 7.4: Task progress band (single, non-agent task)

**Files:**
- Create: `plugins/agent-governor/src/ui/organisms/ProgressBand.ts`
- Modify: `plugins/agent-governor/src/state.ts` (`runtime.mainTasks`)
- Modify: `plugins/agent-governor/hooks/register.ts`
- Test: `plugins/agent-governor/tests/band.test.ts`

**Interfaces:**
- Consumes: `taskReducer`, `progress` (Task 7.1), `Bar` (Task 7.2).
- Produces: `runtime.mainTasks: TaskList`; `bandModel(list: TaskList, title: string | null): { title: string; done: number; total: number; pct: number; current: string } | null`; `ProgressBand(E, m, columns)`.

- [ ] **Step 1: Write the failing test**

```typescript
import { describe, expect, test } from 'claude-code/testing'
import { emptyTasks, taskReducer } from '../src/models/tasks.ts'
import { bandModel } from '../src/ui/organisms/ProgressBand.ts'

describe('progress band', () => {
  test('hidden without tasks', () => {
    expect(bandModel(emptyTasks(), null)).toBe(null)
  })
  test('n/m and percent', () => {
    const l = taskReducer(emptyTasks(), 'TodoWrite', { todos: [
      { content: 'a', status: 'completed' }, { content: 'b', status: 'completed' }, { content: 'c', status: 'in_progress', activeForm: 'Doing c' }, { content: 'd', status: 'pending' },
    ] })
    expect(bandModel(l, 'Launch kit')).toEqual({ title: 'Launch kit', done: 2, total: 4, pct: 50, current: 'Doing c' })
  })
  test('falls back to the current task as title', () => {
    const l = taskReducer(emptyTasks(), 'TaskCreate', { subject: 'Fix login' })
    expect(bandModel(l, null)?.title).toBe('Fix login')
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor`
Expected: FAIL (cannot resolve `ProgressBand.ts`).

- [ ] **Step 3: Write `src/ui/organisms/ProgressBand.ts`**

```typescript
import { Bar } from '../atoms/Bar.ts'
import type { Kit } from '../kit.ts'
import { progress, type TaskList } from '../../models/tasks.ts'

export type BandModel = { title: string; done: number; total: number; pct: number; current: string }

export function bandModel(list: TaskList, title: string | null): BandModel | null {
  const p = progress(list)
  if (!p.total) return null
  return { title: title ?? p.current ?? 'Tasks', done: p.done, total: p.total, pct: Math.round((p.done / p.total) * 100), current: p.current }
}

export function ProgressBand(E: Kit, m: BandModel, columns: number) {
  const barWidth = Math.max(10, Math.min(30, columns - m.title.length - 24))
  return E.Box({
    gap: 1,
    children: [
      E.Text({ color: '#a371f7', children: '●' }),
      E.Text({ bold: true, children: m.title }),
      E.Text({ color: '#a371f7', children: `Tasks ${m.done}/${m.total}` }),
      Bar(E, m.done / m.total, barWidth, '#a371f7'),
      E.Text({ dimColor: true, children: `${m.pct}%` }),
      m.current ? E.Text({ dimColor: true, children: `· ${m.current}` }) : null,
    ].filter(Boolean),
  })
}
```

- [ ] **Step 4: Wire the band**

In `src/state.ts` `runtime` add `mainTasks: emptyTasks()` (import `emptyTasks` from `./models/tasks.ts`).
In `register.ts` `tool.call`, before `if (!e.agentId) return next(e)`:
```typescript
    if (!e.agentId && ['TaskCreate', 'TaskUpdate', 'TodoWrite'].includes(e.tool)) {
      runtime.mainTasks = taskReducer(runtime.mainTasks, e.tool, input)
      redraw($)
    }
```
Add the band hook (it keeps every other mod's band content, e.g. cache-tax):
```typescript
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const below = await next(e)
    const m = bandModel(runtime.mainTasks, state.header?.name ?? null)
    if (!m) return below
    const E = $.ui.resolve(e) as never
    return (E as { Box: (p: object) => unknown }).Box({ flexDirection: 'column', children: [ProgressBand(E, m, e.props.bodyColumns), below] })
  })
```
Reset on `/clear`: in a `session.end` hook with `e.reason === 'clear'`, set `runtime.mainTasks = emptyTasks()`.
Imports: `taskReducer`, `emptyTasks` from `../src/models/tasks.ts`; `bandModel`, `ProgressBand` from `../src/ui/organisms/ProgressBand.ts`.

- [ ] **Step 5: Run tests**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor && bun test packs/agent-governance/tests/ui-boundaries.test.ts`
Expected: PASS.

### Task 7.5: Files pane

**Files:**
- Create: `plugins/agent-governor/src/models/files.ts`
- Create: `plugins/agent-governor/src/ui/organisms/FilesPane.ts`
- Modify: `plugins/agent-governor/src/state.ts` (`runtime.files`)
- Modify: `plugins/agent-governor/hooks/register.ts`
- Test: `plugins/agent-governor/tests/files.test.ts`

**Interfaces:**
- Consumes: `FileRow`, `Legend`, `Chip` (Task 7.2), `toRepoPath` (Task 5.3).
- Produces:
  - `type Touch = 'read' | 'edited'`; `type FilesState = { touched: Map<string, Touch>; current: { verb: 'reading' | 'editing'; path: string } | null; dir: string; expanded: Set<string>; showSizes: boolean; showHidden: boolean; filter: string; listing: Map<string, Array<{ name: string; kind: 'file' | 'dir' | 'other'; size: number }>>; git: { branch: string; dirty: Set<string> } }`; `emptyFiles(): FilesState`
  - `touch(st: FilesState, tool: string, path: string): void`; `parseGitStatus(porcelain: string): { branch: string; dirty: Set<string> }`; `fmtSize(n: number): string`
  - `type FilesModel = { project: string; current: { verb: string; file: string; dir: string } | null; branch: string; gitSummary: string; filter: string; touched: FileRowData[]; rows: FileRowData[] }`; `filesModel(st: FilesState, project: string): FilesModel`
  - `FilesPane(E, m: FilesModel, actions: FilesActions)` with `type FilesActions = { refresh(): void; collapseAll(): void; toggleSizes(): void; up(): void; home(): void; toggleHidden(): void; find(text: string): void; openDir(path: string): void }`; pane id `files`, command `/files`.

- [ ] **Step 1: Write the failing test**

```typescript
import { describe, expect, test } from 'claude-code/testing'
import { emptyFiles, filesModel, fmtSize, parseGitStatus, touch } from '../src/models/files.ts'

describe('files model', () => {
  test('git porcelain', () => {
    const g = parseGitStatus('## main...origin/main\n M src/a.ts\n?? tests/new.test.js\n')
    expect(g.branch).toBe('main')
    expect([...g.dirty]).toEqual(['src/a.ts', 'tests/new.test.js'])
    expect(parseGitStatus('## main\n').dirty.size).toBe(0)
  })
  test('touch and current', () => {
    const st = emptyFiles()
    touch(st, 'Read', 'tests/client.test.js')
    expect(st.current).toEqual({ verb: 'reading', path: 'tests/client.test.js' })
    touch(st, 'Edit', 'src/a.ts')
    touch(st, 'Read', 'src/a.ts')
    expect(st.touched.get('src/a.ts')).toBe('edited')
  })
  test('model: right-now card, summary, touched rows, filter, hidden files', () => {
    const st = emptyFiles()
    touch(st, 'Read', 'tests/client.test.js')
    st.git = parseGitStatus('## main\n')
    st.listing.set('', [
      { name: '.git', kind: 'dir', size: 0 }, { name: 'docs', kind: 'dir', size: 0 }, { name: 'tests', kind: 'dir', size: 0 }, { name: 'README.md', kind: 'file', size: 2048 },
    ])
    let m = filesModel(st, 'weather-app')
    expect(m.current).toEqual({ verb: 'reading', file: 'client.test.js', dir: 'tests' })
    expect(m.gitSummary).toBe('clean, nothing changed')
    expect(m.touched).toHaveLength(1)
    expect(m.rows.map((r) => r.name)).toEqual(['docs', 'tests', 'README.md'])
    st.showHidden = true
    st.filter = 'read'
    m = filesModel(st, 'weather-app')
    expect(m.rows.map((r) => r.name)).toEqual(['README.md'])
  })
  test('sizes', () => {
    expect(fmtSize(512)).toBe('512 B')
    expect(fmtSize(2048)).toBe('2.0 KB')
    expect(fmtSize(3_500_000)).toBe('3.3 MB')
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor`
Expected: FAIL (cannot resolve `../src/models/files.ts`).

- [ ] **Step 3: Write `src/models/files.ts`**

```typescript
import type { FileRowData } from '../ui/molecules/FileRow.ts'

export type Touch = 'read' | 'edited'
type Entry = { name: string; kind: 'file' | 'dir' | 'other'; size: number }

export type FilesState = {
  touched: Map<string, Touch>
  current: { verb: 'reading' | 'editing'; path: string } | null
  dir: string
  expanded: Set<string>
  showSizes: boolean
  showHidden: boolean
  filter: string
  listing: Map<string, Entry[]>
  git: { branch: string; dirty: Set<string> }
}

export function emptyFiles(): FilesState {
  return { touched: new Map(), current: null, dir: '', expanded: new Set(), showSizes: false, showHidden: false, filter: '', listing: new Map(), git: { branch: '', dirty: new Set() } }
}

const READ_TOOLS = new Set(['Read', 'NotebookRead'])
const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])

export function touch(st: FilesState, tool: string, path: string): void {
  if (EDIT_TOOLS.has(tool)) {
    st.touched.set(path, 'edited')
    st.current = { verb: 'editing', path }
  } else if (READ_TOOLS.has(tool)) {
    if (st.touched.get(path) !== 'edited') st.touched.set(path, 'read')
    st.current = { verb: 'reading', path }
  }
}

export function parseGitStatus(porcelain: string): { branch: string; dirty: Set<string> } {
  const lines = porcelain.split('\n').filter(Boolean)
  const head = lines[0]?.startsWith('## ') ? lines.shift() as string : ''
  const branch = head.slice(3).split('...')[0].trim()
  return { branch, dirty: new Set(lines.map((l) => l.slice(3).trim())) }
}

export function fmtSize(n: number): string {
  if (n >= 1_048_576) return `${(n / 1_048_576).toFixed(1)} MB`
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${n} B`
}

const split = (p: string) => {
  const i = p.lastIndexOf('/')
  return i < 0 ? { dir: '', name: p } : { dir: p.slice(0, i), name: p.slice(i + 1) }
}

export type FilesModel = {
  project: string
  current: { verb: string; file: string; dir: string } | null
  branch: string
  gitSummary: string
  filter: string
  touched: FileRowData[]
  rows: FileRowData[]
}

export function filesModel(st: FilesState, project: string): FilesModel {
  const touched: FileRowData[] = [...st.touched].map(([path, t]) => ({ ...split(path), kind: 'file' as const, touched: t, uncommitted: st.git.dirty.has(path), depth: 0 }))
  const rows: FileRowData[] = []
  const walk = (dir: string, depth: number) => {
    for (const e of st.listing.get(dir) ?? []) {
      if (!st.showHidden && e.name.startsWith('.')) continue
      const path = dir ? `${dir}/${e.name}` : e.name
      const matches = !st.filter || e.name.toLowerCase().includes(st.filter.toLowerCase())
      if (matches) {
        rows.push({
          name: e.name, dir, kind: e.kind, depth, expanded: st.expanded.has(path),
          size: st.showSizes && e.kind === 'file' ? fmtSize(e.size) : undefined,
          touched: st.touched.get(path), uncommitted: st.git.dirty.has(path),
        })
      }
      if (e.kind === 'dir' && st.expanded.has(path)) walk(path, depth + 1)
    }
  }
  walk(st.dir, 0)
  const cur = st.current ? split(st.current.path) : null
  const n = st.git.dirty.size
  return {
    project,
    current: st.current && cur ? { verb: st.current.verb, file: cur.name, dir: cur.dir } : null,
    branch: st.git.branch || '—',
    gitSummary: n ? `${n} file${n === 1 ? '' : 's'} not committed` : 'clean, nothing changed',
    filter: st.filter,
    touched,
    rows,
  }
}
```

- [ ] **Step 4: Write `src/ui/organisms/FilesPane.ts`**

```typescript
import { Chip } from '../atoms/Chip.ts'
import type { Kit } from '../kit.ts'
import { FileRow } from '../molecules/FileRow.ts'
import { Legend } from '../molecules/Legend.ts'
import type { FilesModel } from '../../models/files.ts'

export type FilesActions = {
  refresh(): void; collapseAll(): void; toggleSizes(): void; up(): void; home(): void
  toggleHidden(): void; find(text: string): void; openDir(path: string): void
}

export function FilesPane(E: Kit, m: FilesModel, a: FilesActions) {
  const btn = (key: string, label: string, onPress: () => void) => E.Button({ key, label, onPress })
  const now = m.current
    ? [E.Text({ color: '#b392f0', bold: true, children: 'RIGHT NOW' }), E.Text({ bold: true, children: `Claude is ${m.current.verb} ${m.current.file}` }), E.Text({ dimColor: true, children: m.current.dir ? `in ${m.current.dir}` : 'in project root' })]
    : [E.Text({ dimColor: true, children: 'Claude has not touched a file yet' })]
  return E.Box({
    flexDirection: 'column', gap: 1,
    children: [
      E.Box({
        borderStyle: 'round', paddingX: 1, flexDirection: 'column',
        children: [
          ...now,
          E.Box({ justifyContent: 'space-between', children: [E.Text({ bold: true, children: ` ${m.branch}` }), E.Text({ dimColor: true, children: m.gitSummary })] }),
          Legend(E),
        ],
      }),
      E.Input({ key: 'find', placeholder: 'Find a file', value: m.filter, onInput: (v: string) => a.find(v) }),
      E.Box({ gap: 1, flexWrap: 'wrap', children: [
        btn('refresh', 'Refresh', a.refresh), btn('collapse', 'Collapse all', a.collapseAll), btn('sizes', 'Show sizes', a.toggleSizes),
        btn('up', 'Up a folder', a.up), btn('home', 'Back to project', a.home), btn('hidden', 'Hide hidden files', a.toggleHidden),
      ] }),
      E.Box({
        borderStyle: 'round', paddingX: 1, flexDirection: 'column',
        children: [
          E.Box({ justifyContent: 'space-between', children: [E.Text({ dimColor: true, bold: true, children: 'CLAUDE TOUCHED' }), E.Text({ dimColor: true, children: `${m.touched.length} FILE${m.touched.length === 1 ? '' : 'S'}` })] }),
          ...m.touched.map((f) => FileRow(E, f)),
          m.touched.length ? null : Chip(E, 'nothing yet', 'gray'),
        ].filter(Boolean),
      }),
      E.Box({ justifyContent: 'space-between', children: [E.Text({ dimColor: true, bold: true, children: 'ALL FILES' }), E.Text({ dimColor: true, bold: true, children: m.project.toUpperCase() })] }),
      ...m.rows.map((f) => FileRow(E, f, f.kind === 'dir' ? () => a.openDir(f.dir ? `${f.dir}/${f.name}` : f.name) : undefined)),
    ],
  })
}
```

- [ ] **Step 5: Wire the files pane**

In `src/state.ts` `runtime` add `files: emptyFiles()` (import from `./models/files.ts`).
In `register.ts`:
```typescript
async function refreshFiles($: Api): Promise<void> {
  const st = runtime.files
  const git = await $.process.run(['git', 'status', '--porcelain=v1', '-b'], { cwd: state.cwd, timeoutMs: 5000 })
  st.git = git.exitCode === 0 ? parseGitStatus(git.stdout) : { branch: '', dirty: new Set() }
  st.listing.clear()
  for (const dir of [st.dir, ...st.expanded]) {
    const entries = await $.fs.list(dir || '.')
    st.listing.set(dir, entries.filter((x) => x.kind !== 'other' || x.isLink).map((x) => ({ name: x.name, kind: x.kind, size: x.size })))
  }
  redraw($)
}
```
Hooks:
```typescript
  on('ui.render', { component: 'Pane', requestId: 'files' }, async ($, e) => {
    const st = runtime.files
    if (!st.listing.size) await refreshFiles($)
    const project = state.cwd.split('/').pop() ?? 'project'
    return FilesPane($.ui.resolve(e) as never, filesModel(st, project), {
      refresh: () => void refreshFiles($),
      collapseAll: () => { st.expanded.clear(); redraw($) },
      toggleSizes: () => { st.showSizes = !st.showSizes; redraw($) },
      up: () => { st.dir = st.dir.includes('/') ? st.dir.slice(0, st.dir.lastIndexOf('/')) : ''; void refreshFiles($) },
      home: () => { st.dir = ''; st.expanded.clear(); void refreshFiles($) },
      toggleHidden: () => { st.showHidden = !st.showHidden; redraw($) },
      find: (text) => { st.filter = text; redraw($) },
      openDir: (path) => { if (st.expanded.has(path)) st.expanded.delete(path); else st.expanded.add(path); void refreshFiles($) },
    })
  })

  on('command.run', { command: 'files' }, async ($) => {
    await $.ui.open({ id: 'files', title: 'Files' })
    return {}
  })
```
Register the command in `session.start`: `await $.command.register({ name: 'files', description: 'Open the Files pane' })`.
In `tool.call` (all loops, before the `!e.agentId` return): 
```typescript
    const fp = input.file_path ?? input.notebook_path
    if (typeof fp === 'string') { touch(runtime.files, e.tool, toRepoPath(fp, state.cwd)); redraw($) }
```
After an `Edit`/`Write` call completes the git state changes: in the same hook, when the tool is in `EDIT_TOOLS`, run `const r = await next(e); void refreshFiles($); return r` for main-loop calls (subagent calls keep their existing path).
Imports: `emptyFiles`, `filesModel`, `parseGitStatus`, `touch` from `../src/models/files.ts`; `FilesPane` from `../src/ui/organisms/FilesPane.ts`.

- [ ] **Step 6: Run tests and validate**

Run: `claude plugin test packs/agent-governance/plugins/agent-governor && claude plugin validate --strict packs/agent-governance/plugins/agent-governor && bun test packs/agent-governance/tests`
Expected: PASS; validate lists `process.run`, `fs.list` among calls.

- [ ] **Step 7: Live check of all three surfaces**

Run: `bash packs/agent-governance/install.sh && claude plugin update agent-governor@claude-setup`
In `/tmp/hello-run`: (a) `/files` → pane like `docs/references/files-pane.png`; ask Claude to read `add.js` → "RIGHT NOW Claude is reading add.js", touched list shows it with a Reading chip. (b) Ask Claude for a 3-step task with a task list → band above the prompt shows `Tasks n/3` with bar and percent. (c) Run the fixture `/phase-run` (Task 4.1 Step 4) → Agents pane like `docs/references/agents-pane.jpg`: cards, Running/Finished/Planned groups, sprites, steps, ctx %, tokens, cost, time.
Take a screenshot of each and save to `packs/agent-governance/docs/screens/`.

### Task 7.6: Third-party and built-in mods

**Files:**
- Modify: `packs/agent-governance/install.md`
- Modify: `packs/agent-governance/UPSTREAM.md`

- [ ] **Step 1: Install cache-tax**

Run: `claude plugin marketplace add karanb192/claude-code-mods && claude plugin install cache-tax@claude-code-mods`
Then in a session: `/plugin` lists `cache-tax`; `/cache-tax` shows the card; `/cache-tax guard refuse` (default). Do not run `/keepwarm always`.

- [ ] **Step 2: Enable you-should-know**

In a session: `/plugin enable cc-plugin-you-should-know@builtin`; `/plugin` → Installed → Built-in shows it enabled.

- [ ] **Step 3: Install agents-observe**

Run: `claude plugin marketplace add simple10/agents-observe && claude plugin install agents-observe` (Docker running); open the dashboard URL from Task 7.3 Step 1.

- [ ] **Step 4: Document**

Append to `install.md` steps:
```markdown
7. cache-tax (cold-send guard): `claude plugin marketplace add karanb192/claude-code-mods`,
   `claude plugin install cache-tax@claude-code-mods`. Keep-warm only on demand
   (`/keepwarm 90m` before a break); never `/keepwarm always` (every ping costs a cache read).
8. you-should-know (built-in heads-up side agent): `/plugin enable cc-plugin-you-should-know@builtin`.
   It costs tokens; check its share in `/usage` (Attribution) after a week.
9. Panes: `/agents-board` (agents), `/files` (files); the task band appears by itself
   when the main session keeps a task list.
```
Add rows to `UPSTREAM.md`:
```markdown
| cache-tax mod | karanb192/cache-tax (installed via karanb192/claude-code-mods marketplace) | MIT |
| you-should-know mod | built into Claude Code (`cc-plugin-you-should-know@builtin`) | Anthropic |
| agents-observe | simple10/agents-observe | see repo LICENSE |
| Agents/Files pane design | reference screenshots from "Mods will 10x your Claude Code" (RoboNuggets), own implementation | — |
```

### Task 7.7: Usage report script

**Files:**
- Create: `packs/agent-governance/scripts/usage_report.py`
- Create: `packs/agent-governance/tests/fixtures/usage/session-1.jsonl`, `packs/agent-governance/tests/fixtures/usage/session-1/subagents/agent-x.jsonl`, `packs/agent-governance/tests/fixtures/usage/session-1/subagents/agent-x.meta.json`
- Create: `packs/agent-governance/tests/usage_report.test.ts`

**Interfaces:**
- Produces: `python3 scripts/usage_report.py <project-dir> [--session <id-prefix>]` → table per session (main tokens, subagent count, subagent tokens) and, with `--session`, per subagent (`description`, turns, total tokens, max context, model).

- [ ] **Step 1: Write fixtures**

`session-1.jsonl`:
```json
{"type":"user","timestamp":"2026-10-08T10:00:00Z","message":{"content":"hello"}}
{"type":"assistant","timestamp":"2026-10-08T10:00:05Z","message":{"id":"m1","model":"claude-opus-5-5","usage":{"input_tokens":10,"output_tokens":20,"cache_read_input_tokens":1000,"cache_creation_input_tokens":100}}}
```
`session-1/subagents/agent-x.jsonl`:
```json
{"type":"assistant","timestamp":"2026-10-08T10:01:00Z","message":{"id":"s1","model":"claude-sonnet-5-5","usage":{"input_tokens":5,"output_tokens":5,"cache_read_input_tokens":200000,"cache_creation_input_tokens":0}}}
{"type":"assistant","timestamp":"2026-10-08T10:01:10Z","message":{"id":"s1","model":"claude-sonnet-5-5","usage":{"input_tokens":5,"output_tokens":5,"cache_read_input_tokens":200000,"cache_creation_input_tokens":0}}}
{"type":"assistant","timestamp":"2026-10-08T10:01:20Z","message":{"id":"s2","model":"claude-sonnet-5-5","usage":{"input_tokens":5,"output_tokens":5,"cache_read_input_tokens":300000,"cache_creation_input_tokens":0}}}
```
`session-1/subagents/agent-x.meta.json`:
```json
{"agentType":"implementer","description":"implementer·T1","model":"sonnet"}
```

- [ ] **Step 2: Write the failing test**

```typescript
import { expect, test } from 'bun:test'

const dir = new URL('./fixtures/usage/', import.meta.url).pathname
const script = new URL('../scripts/usage_report.py', import.meta.url).pathname

test('session table', () => {
  const out = Bun.spawnSync(['python3', script, dir]).stdout.toString()
  expect(out).toContain('session-')
  expect(out).toContain('main=1.1k')
  expect(out).toContain('subs=1/2t')
})

test('per-subagent table dedupes message ids', () => {
  const out = Bun.spawnSync(['python3', script, dir, '--session', 'session-1']).stdout.toString()
  expect(out).toContain('implementer·T1')
  expect(out).toContain('turns=2')
  expect(out).toContain('tokens=500.0k')
  expect(out).toContain('maxctx=300.0k')
})
```

- [ ] **Step 3: Run to verify it fails**

Run: `bun test packs/agent-governance/tests/usage_report.test.ts`
Expected: FAIL (script missing).

- [ ] **Step 4: Write `scripts/usage_report.py`**

```python
#!/usr/bin/env python3
"""Token usage per session and per subagent from Claude Code transcripts."""
import argparse
import glob
import json
import os


def fmt(n):
    if n >= 1_000_000:
        return f"{n / 1_000_000:.1f}M"
    if n >= 1_000:
        return f"{n / 1_000:.1f}k"
    return str(n)


def scan(path):
    seen, turns, total, maxctx, model = set(), 0, 0, 0, None
    with open(path, errors="ignore") as fh:
        for line in fh:
            try:
                d = json.loads(line)
            except ValueError:
                continue
            m = d.get("message") or {}
            if d.get("type") != "assistant" or "usage" not in m or m.get("id") in seen:
                continue
            seen.add(m.get("id"))
            u = m["usage"]
            ctx = sum(u.get(k, 0) or 0 for k in ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"))
            total += ctx + (u.get("output_tokens", 0) or 0)
            maxctx = max(maxctx, ctx)
            model = model or m.get("model")
            turns += 1
    return turns, total, maxctx, model


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("project_dir")
    ap.add_argument("--session")
    a = ap.parse_args()
    base = a.project_dir.rstrip("/") + "/"
    if a.session:
        for f in sorted(glob.glob(f"{base}{a.session}*/subagents/**/agent-*.jsonl", recursive=True)):
            meta = {}
            try:
                meta = json.load(open(f[:-6] + ".meta.json"))
            except (OSError, ValueError):
                pass
            turns, total, maxctx, model = scan(f)
            print(f"{meta.get('description', os.path.basename(f)):32} {meta.get('agentType', '?'):18} turns={turns} tokens={fmt(total)} maxctx={fmt(maxctx)} {model}")
        return
    for f in sorted(glob.glob(base + "*.jsonl")):
        sid = os.path.basename(f)[:-6]
        turns, total, _, _ = scan(f)
        subs = glob.glob(f"{base}{sid}/subagents/**/agent-*.jsonl", recursive=True)
        sub_turns = sub_total = 0
        for s in subs:
            t, tot, _, _ = scan(s)
            sub_turns += t
            sub_total += tot
        print(f"{sid[:8]} turns={turns} main={fmt(total)} subs={len(subs)}/{sub_turns}t subtokens={fmt(sub_total)}")


if __name__ == "__main__":
    main()
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `bun test packs/agent-governance/tests/usage_report.test.ts`
Expected: PASS.

### Phase 7 gate

- [ ] `code-reviewer·P7` and `design-reviewer·P7` (panes vs. the reference screenshots in `docs/screens/`) over the phase diff; blocking findings fixed.
- [ ] Matej accepts (he has seen the three live surfaces in Task 7.5 Step 7).
- [ ] Commit:
```bash
git add packs/agent-governance/plugins/agent-governor packs/agent-governance/scripts/usage_report.py packs/agent-governance/tests packs/agent-governance/docs packs/agent-governance/install.md packs/agent-governance/UPSTREAM.md
git commit -m "feat(governance): agents, files and progress panes"
```
- [ ] Vault line: `- 2026-10-08 — agent governance phase 7: Agents pane (reference design), task band, Files pane, cache-tax, you-should-know, agents-observe, usage_report.py`.

---

## Phase 8 — Design and motion roster

### Task 8.1: Design roles and web-video encoder

**Files:**
- Modify: `plugins/agent-governor/src/roster.ts` (add 3 roles)
- Create: `packs/agent-governance/agents/{designer,motion-designer,design-reviewer}.md`
- Create: `packs/agent-governance/scripts/encode-web-video.sh`
- Create: `packs/agent-governance/tests/encode.test.ts`

**Interfaces:**
- Produces: roles `designer`, `motion-designer`, `design-reviewer` in `ROSTER`; `encode-web-video.sh <input.mp4> <out-dir> <name>` → `<name>.webm` (AV1, fallback VP9 if `libsvtav1` is missing), `<name>.mp4` (H.264, `+faststart`), `<name>-720.webm`, `<name>-720.mp4`, `<name>.avif` poster (WebP if AVIF encoding is unavailable); exits 1 if a desktop file exceeds 1.5 MB or a 720p file exceeds 600 KB.

- [ ] **Step 1: Write the failing tests**

Roster test covers the new roles automatically once they are in `ROSTER`. `tests/encode.test.ts`:
```typescript
import { expect, test } from 'bun:test'
import { mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const script = new URL('../scripts/encode-web-video.sh', import.meta.url).pathname

test('encodes a lag-free web loop set', () => {
  const dir = mkdtempSync(join(tmpdir(), 'enc-'))
  const src = join(dir, 'src.mp4')
  Bun.spawnSync(['ffmpeg', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=1920x1080:rate=30:duration=3', '-f', 'lavfi', '-i', 'sine=duration=3', '-shortest', '-pix_fmt', 'yuv420p', src])
  const out = join(dir, 'out')
  const p = Bun.spawnSync(['bash', script, src, out, 'hero'])
  expect(p.exitCode).toBe(0)
  const files = readdirSync(out)
  for (const f of ['hero.webm', 'hero.mp4', 'hero-720.webm', 'hero-720.mp4']) expect(files).toContain(f)
  expect(files.some((f) => f === 'hero.avif' || f === 'hero.webp')).toBe(true)
  const audio = Bun.spawnSync(['ffprobe', '-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', join(out, 'hero.mp4')]).stdout.toString().trim()
  expect(audio).toBe('')
  const mp4 = readFileSync(join(out, 'hero.mp4'))
  expect(mp4.indexOf('moov')).toBeLessThan(mp4.indexOf('mdat'))
  expect(statSync(join(out, 'hero.mp4')).size).toBeLessThan(1_500_000)
  expect(statSync(join(out, 'hero-720.mp4')).size).toBeLessThan(600_000)
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `bun test packs/agent-governance/tests`
Expected: FAIL (roster files for new roles missing after Step 3 adds them to ROSTER; encode script missing).

- [ ] **Step 3: Add roles to `src/roster.ts`**

```typescript
  designer: { model: 'opus', effort: 'high', maxTurns: 80, budgetTokens: 8_000_000, canWrite: true, taskScoped: true },
  'motion-designer': { model: 'opus', effort: 'high', maxTurns: 80, budgetTokens: 8_000_000, canWrite: true, taskScoped: true },
  'design-reviewer': { model: 'opus', effort: 'high', maxTurns: 30, budgetTokens: 3_000_000, canWrite: false, taskScoped: false },
```

- [ ] **Step 4: Write `scripts/encode-web-video.sh`**

```bash
#!/usr/bin/env bash
# Web-ready, lag-free video set: AV1/VP9 WebM + H.264 MP4 (faststart), 1080p + 720p, no audio, poster.
set -euo pipefail
in="$1"; out="$2"; name="$3"
mkdir -p "$out"
if ffmpeg -hide_banner -encoders 2>/dev/null | grep -q libsvtav1; then
  webm=(-c:v libsvtav1 -crf 38 -preset 6 -pix_fmt yuv420p)
else
  webm=(-c:v libvpx-vp9 -crf 36 -b:v 0 -row-mt 1 -pix_fmt yuv420p)
fi
mp4=(-c:v libx264 -crf 26 -preset slow -profile:v high -pix_fmt yuv420p -movflags +faststart)

enc() { # scale suffix
  local vf="scale=-2:$1:flags=lanczos,fps=30"
  ffmpeg -v error -y -i "$in" -an -vf "$vf" "${webm[@]}" "$out/$name$2.webm"
  ffmpeg -v error -y -i "$in" -an -vf "$vf" "${mp4[@]}" "$out/$name$2.mp4"
}
enc 1080 ""
enc 720 "-720"

if ! ffmpeg -v error -y -i "$in" -frames:v 1 -vf "scale=-2:1080" -c:v libaom-av1 -still-picture 1 -crf 30 "$out/$name.avif" 2>/dev/null; then
  rm -f "$out/$name.avif"
  ffmpeg -v error -y -i "$in" -frames:v 1 -vf "scale=-2:1080" -quality 80 "$out/$name.webp"
fi

fail=0
for f in "$out/$name.webm" "$out/$name.mp4"; do
  [[ $(stat -f%z "$f" 2>/dev/null || stat -c%s "$f") -le 1500000 ]] || { echo "over 1.5 MB: $f"; fail=1; }
done
for f in "$out/$name-720.webm" "$out/$name-720.mp4"; do
  [[ $(stat -f%z "$f" 2>/dev/null || stat -c%s "$f") -le 600000 ]] || { echo "over 600 KB: $f"; fail=1; }
done
ls -la "$out"
exit $fail
```

- [ ] **Step 5: Write the three agent files**

`designer.md`:
```markdown
---
name: designer
description: Designs and builds UI with the impeccable workflow inside one task's allowed paths. Dispatched by the orchestrator only.
tools: Read, Edit, Write, Bash, Grep, Glob
model: opus
effort: high
maxTurns: 80
skills: [impeccable:impeccable, ui-ux-pro-max:ui-ux-pro-max, humanizer]
mcpServers: [stitch, chrome-devtools]
---

You design and build one UI task.

Order: ui-ux-pro-max (research: style, palette, type, UX rules) → `/impeccable craft`
(direction + build) → `/impeccable audit` → humanizer on all UI copy. Use taste only
when the brief says "landing/portfolio quick", never together with impeccable.
Rules: libraries only from `~/vault/wiki/domains/frontend-stack.md`; styles only from
the project's design tokens; Atomic Design (atoms → molecules → organisms →
templates → pages, imports only downward, data and side effects only in pages);
`prefers-reduced-motion` always. Use the stitch MCP for design examples and design
systems, chrome-devtools to verify the result visually at 375, 768 and 1440 px.
Hand motion work to motion-designer (list it in concerns).
```
(+ Output contract block)

`motion-designer.md`:
```markdown
---
name: motion-designer
description: Creates motion — live web/app animation (GSAP, CSS) or rendered video (Remotion, HyperFrames) — choosing the stack that fits the goal. Dispatched by the orchestrator only.
tools: Read, Edit, Write, Bash, Grep, Glob
model: opus
effort: high
maxTurns: 80
skills: [design-motion-principles]
mcpServers: [chrome-devtools, elevenlabs]
---

You create one motion deliverable.

1. Brief: goal, medium (live UI or video), duration, platform, audience.
2. Stack record (write it first, 3 lines, in your report):
   - interactive motion in a web page or app → GSAP (+ Lenis) or CSS;
   - video: explainer, promo, release, social, data-driven or templated → Remotion;
   - video: quick one-off clip or prototype from HTML → HyperFrames;
   - video embedded in a web page or app → Remotion or HyperFrames, then the encoder;
   - 3D or shaders → Spline or Paper Shaders.
   Simple vector motion is never rendered to video; keep it live GSAP/CSS.
3. Storyboard: beats with ms timing and easing per beat.
4. Build. Remotion: follow the installed Remotion skills. HyperFrames: follow the
   installed HyperFrames skills (HTML + GSAP timeline). Voiceover: elevenlabs MCP.
5. Preview: Remotion Studio, HyperFrames preview, or the browser via chrome-devtools.
6. Audit with design-motion-principles (audit mode) and the Apple checklist below.
7. Output:
   - web/app video → `bash ~/projects/claude-setup/packs/agent-governance/scripts/encode-web-video.sh <render.mp4> <out-dir> <name>`
     and embed as `<video muted playsinline loop preload="metadata" poster=…>` with
     WebM then MP4 `<source>`, a 720p `<source media="(max-width: 768px)">`, lazy
     load via IntersectionObserver, pause off-screen, poster only under
     `prefers-reduced-motion`;
   - live motion → chrome-devtools performance trace: 60 fps, only `transform` and
     `opacity` animated, no layout thrash.
8. Handoff: files, sizes, poster, stack record.

Apple HIG motion checklist: motion only with a purpose; motion optional (never the
only carrier of information; minimized under Reduce Motion); realistic feedback that
follows gestures; brief and precise feedback; no added motion on frequent
interactions; cancelable — never make people wait for an animation; steady 30–60 fps;
no motion at the edges of the view and no sustained ~0.2 Hz oscillation; fade instead
of flying a relocated object.
```
(+ Output contract block)

`design-reviewer.md`:
```markdown
---
name: design-reviewer
description: Phase-gate design review — impeccable audit and critique plus motion audit of the phase diff. Dispatched by the orchestrator at a phase gate only.
tools: Read, Grep, Glob, Bash
model: opus
effort: high
maxTurns: 30
skills: [impeccable:impeccable, design-motion-principles]
mcpServers: [chrome-devtools]
---

Run `/impeccable audit` and `/impeccable critique` on the changed UI, and
design-motion-principles in audit mode on changed motion. Check the Apple HIG motion
checklist and `prefers-reduced-motion`. Return JSON (verdict, findings); never edit
files.
```
(+ Output contract block)

- [ ] **Step 6: Install video skills and add UPSTREAM rows**

Run: `brew install ffmpeg; bunx skills add remotion-dev/skills; bunx skills add heygen-com/hyperframes; ls ~/.claude/skills | grep -iE "remotion|hyperframes"`
Expected: skill directories listed. Add rows to `UPSTREAM.md`: `| designer, motion-designer, design-reviewer | own; skills: impeccable, ui-ux-pro-max, design-motion-principles, humanizer, Remotion skills, HyperFrames skills | see each skill |`.

- [ ] **Step 7: Run the tests to verify they pass**

Run: `chmod +x packs/agent-governance/scripts/encode-web-video.sh && bun test packs/agent-governance/tests && claude plugin test packs/agent-governance/plugins/agent-governor`
Expected: PASS.

### Phase 8 gate

- [ ] `design-reviewer` is not needed for this phase (no UI); `code-reviewer·P8` over the encoder script; blocking findings fixed.
- [ ] Matej accepts.
- [ ] Commit:
```bash
git add packs/agent-governance/agents packs/agent-governance/scripts/encode-web-video.sh packs/agent-governance/tests/encode.test.ts packs/agent-governance/plugins/agent-governor/src/roster.ts packs/agent-governance/UPSTREAM.md
git commit -m "feat(governance): design and motion roles"
```
- [ ] Vault line: `- 2026-10-08 — agent governance phase 8: designer, motion-designer (Remotion/HyperFrames/GSAP + encoder), design-reviewer`.

---

## Phase 9 — TEAM mode

### Task 9.1: Lead rules and teammate wrappers

**Files:**
- Create: `packs/agent-governance/TEAM/README.md`, `packs/agent-governance/TEAM/lead.md`
- Modify: `packs/agent-governance/install.sh` (copy `TEAM/lead.md` → `~/.claude/agents/team-lead.md`)

**Interfaces:**
- Produces: agent `team-lead` (lead rules); teammates reuse roster definitions by name (`Spawn a teammate using the security-reviewer agent type…`).

- [ ] **Step 1: Write `TEAM/lead.md`**

```markdown
---
name: team-lead
description: Rules for the lead session in claude-team mode (xhigh/max effort). Loaded by the lead, not spawned.
model: opus
effort: high
---

You are the team lead. You never implement. You:
1. Read the approved phase header from `.superpowers/runs/current-phase.json`; refuse
   to start if `approved_by_matej` is not true.
2. Create one task per header task (`T<n> <title>`) and one per gate role
   (`P<n> <role>`), with dependencies (gate tasks depend on all T tasks).
3. Spawn teammates only from roster agent types, named `<role>·<task>`, at most 4
   at a time; each teammate owns different files.
4. Wait for teammates; never take over their tasks.
5. When all tasks are complete, report to Matej and stop. Never commit before Matej
   accepts; then one commit for the phase.
```

- [ ] **Step 2: Write `TEAM/README.md`**

```markdown
# TEAM mode (agent teams)

Use for xhigh/max effort phases with parallel, independent work: review panels,
cross-layer modules. Not for sequential task chains (use `/phase-run`).

Start: `claude-team` (alias = `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1 claude --effort xhigh --teammate-mode tmux`; run inside tmux or iTerm2 for split panes).
First prompt: `Act as team-lead per ~/.claude/agents/team-lead.md for the current phase.`
Gate hooks (`TEAM/hooks/`) are installed by `install.sh` into the project's
`.claude/settings.json` only when you run `install.sh --team-hooks <project>`.
Agent teams are never enabled globally: with them on, named subagents become teammates.
```

- [ ] **Step 3: Extend `install.sh`**

Add after the `cp "$here"/workflows/*.js …` line:
```bash
cp "$here/TEAM/lead.md" "$target/agents/team-lead.md"
```
Add to `tests/install.test.ts` first test: `expect(readdirSync(join(target, 'agents'))).toContain('team-lead.md')`.

- [ ] **Step 4: Run tests**

Run: `bun test packs/agent-governance/tests/install.test.ts`
Expected: PASS.

### Task 9.2: Team gate hooks

**Files:**
- Create: `packs/agent-governance/TEAM/hooks/task-gate.ts`
- Create: `packs/agent-governance/tests/task-gate.test.ts`
- Modify: `packs/agent-governance/install.sh` (`--team-hooks <project>` merges hooks into `<project>/.claude/settings.json`)

**Interfaces:**
- Consumes: S5 field names from `SPIKES.md`; phase header file format (Task 5.2).
- Produces: `bun TEAM/hooks/task-gate.ts <created|completed|idle>` reading hook JSON on stdin; exit 0 = allow, exit 2 + stderr = block with feedback.

- [ ] **Step 1: Write the failing test**

```typescript
import { expect, test } from 'bun:test'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const gate = new URL('../TEAM/hooks/task-gate.ts', import.meta.url).pathname

function project(verify = 'true') {
  const dir = mkdtempSync(join(tmpdir(), 'team-'))
  mkdirSync(join(dir, '.superpowers/runs'), { recursive: true })
  writeFileSync(join(dir, '.superpowers/runs/current-phase.json'), JSON.stringify({
    plan: 'p', phase: 4, name: 'Mesh', tasks: [17], budget_tokens: 1, role_budgets: {}, fix_rounds_max: 2,
    gate: ['code-reviewer'], allowed_paths: {}, verify_cmd: verify, approved_by_matej: true,
  }))
  return dir
}

const run = (mode: string, payload: object, cwd: string) =>
  Bun.spawnSync(['bun', gate, mode], { cwd, stdin: Buffer.from(JSON.stringify({ cwd, ...payload })) })

test('created: only planned tasks', () => {
  const dir = project()
  expect(run('created', { task_subject: 'T17 core state' }, dir).exitCode).toBe(0)
  expect(run('created', { task_subject: 'P4 code-reviewer' }, dir).exitCode).toBe(0)
  const bad = run('created', { task_subject: 'refactor everything' }, dir)
  expect(bad.exitCode).toBe(2)
  expect(bad.stderr.toString()).toContain('not in phase 4')
})

test('completed: T task requires a green verify command', () => {
  expect(run('completed', { task_subject: 'T17 core state' }, project('true')).exitCode).toBe(0)
  expect(run('completed', { task_subject: 'T17 core state' }, project('false')).exitCode).toBe(2)
})

test('no phase file: allow everything', () => {
  const dir = mkdtempSync(join(tmpdir(), 'team-'))
  expect(run('created', { task_subject: 'anything' }, dir).exitCode).toBe(0)
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `bun test packs/agent-governance/tests/task-gate.test.ts`
Expected: FAIL (script missing).

- [ ] **Step 3: Write `TEAM/hooks/task-gate.ts`**

Field names come from the declared hook inputs (`task_subject`, `teammate_name`).
```typescript
#!/usr/bin/env bun
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const mode = process.argv[2]
const payload = JSON.parse(await Bun.stdin.text()) as Record<string, any>
const cwd: string = payload.cwd ?? process.cwd()
const file = join(cwd, '.superpowers/runs/current-phase.json')
if (!existsSync(file)) process.exit(0)
const h = JSON.parse(readFileSync(file, 'utf8'))
if (h.approved_by_matej !== true) process.exit(0)

const subject = String(payload.task_subject ?? '')
const id = /^([TP])(\d+)\b/.exec(subject.trim())

function block(msg: string): never {
  console.error(msg)
  process.exit(2)
}

if (mode === 'created') {
  if (!id) block(`Task "${subject}" is not in phase ${h.phase}: subjects must start with T<n> or P<n>.`)
  const n = Number(id[2])
  if (id[1] === 'T' && !h.tasks.includes(n)) block(`Task T${n} is not in phase ${h.phase} (tasks: ${h.tasks.join(', ')}).`)
  if (id[1] === 'P' && n !== h.phase) block(`P${n} is not the current phase ${h.phase}.`)
  process.exit(0)
}

if (mode === 'completed') {
  if (id && id[1] === 'T') {
    const r = Bun.spawnSync(['bash', '-lc', h.verify_cmd], { cwd })
    if (r.exitCode !== 0) block(`Verify command failed for ${subject}: ${r.stderr.toString().slice(-400)}`)
  }
  process.exit(0)
}

// TeammateIdle carries only teammate_name and team_name: no open-task signal, so it is logged, never blocked.
process.exit(0)
```

- [ ] **Step 4: Add `--team-hooks` to `install.sh`**

Append:
```bash
if [[ "${1:-}" == "--team-hooks" ]]; then
  proj="$2"; settings="$proj/.claude/settings.json"; gate="$here/TEAM/hooks/task-gate.ts"
  mkdir -p "$proj/.claude"; [[ -f "$settings" ]] || echo '{}' > "$settings"
  bun -e "
    const f = '$settings'; const s = JSON.parse(await Bun.file(f).text()); s.hooks ??= {};
    const h = (m) => [{ hooks: [{ type: 'command', command: 'bun $gate ' + m }] }];
    s.hooks.TaskCreated = h('created'); s.hooks.TaskCompleted = h('completed'); s.hooks.TeammateIdle = h('idle');
    await Bun.write(f, JSON.stringify(s, null, 2));"
  echo "team hooks installed into $settings"
  exit 0
fi
```
Move this block to the top of the script, right after `here=…`, so `--team-hooks` does not run the normal install.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `bun test packs/agent-governance/tests`
Expected: PASS.

### Phase 9 gate

- [ ] `code-reviewer·P9` + `security-reviewer·P9` (hook runs `verify_cmd` from a file → command injection surface: only the project's own approved header; reviewer confirms) ; blocking findings fixed.
- [ ] Matej accepts.
- [ ] Commit:
```bash
git add packs/agent-governance/TEAM packs/agent-governance/install.sh packs/agent-governance/tests/install.test.ts packs/agent-governance/tests/task-gate.test.ts
git commit -m "feat(governance): team mode lead and gate hooks"
```
- [ ] Vault line: `- 2026-10-08 — agent governance phase 9: TEAM mode (claude-team, team-lead, task gate hooks)`.

---

## Phase 10 — Calibration on SP3a and Definition of Done

### Task 10.1: Calibration run

**Files:**
- Modify: `packs/agent-governance/plugins/agent-governor/src/roster.ts` (calibrated `maxTurns`/`budgetTokens`)
- Modify: `packs/agent-governance/agents/*.md` (matching `maxTurns`)
- Create: `packs/agent-governance/CALIBRATION.md`
- Modify (aios repo, its own phase commit): `~/projects/aios/vault/session-handoff.md`, `~/projects/aios/CLAUDE.md`

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Prepare the SP3a Phase 4 header**

In `~/projects/aios`, ask the planner role (`planner·P4`) to produce the Phase 4 header for tasks 17–20 from `docs/superpowers/plans/2026-10-05-shell-foundation/phase-4-mesh.md` (budgets, allowed paths, `verify_cmd: "cd apps/shell && bunx vitest run"`, gate). Present it to Matej; after his approval write it to `.superpowers/runs/current-phase.json` with `approved_by_matej: true`.

- [ ] **Step 2: Run the phase**

Run `/phase-run` with the header, the four task briefs (task text from the phase file) and `base = git rev-parse HEAD`. Keep `/agents-board` open. Handle incidents as Matej decides.

- [ ] **Step 3: Measure**

Run: `python3 ~/projects/claude-setup/packs/agent-governance/scripts/usage_report.py ~/.claude/projects/-Users-matej-projects-aios --session <this session id prefix>`
Expected: every agent `maxctx` < 200k; no agent turns > its maxTurns. Also open `/usage`, press `w`, and note the Attribution share of `cc-plugin-you-should-know` and `cache-tax`; Matej decides whether you-should-know stays enabled.

- [ ] **Step 4: Calibrate**

For each role: new `maxTurns` = max(observed turns × 1.5, current value × 0.5) rounded to 5; new `budgetTokens` = observed tokens × 1.5 rounded to 0.5M. Update `roster.ts` and the matching `maxTurns` in `agents/*.md`; run `bun test packs/agent-governance/tests && claude plugin test packs/agent-governance/plugins/agent-governor`; re-run `install.sh`.

- [ ] **Step 5: Write `CALIBRATION.md`**

```markdown
# Calibration — SP3a Phase 4 (aios)

| Agent | turns | tokens | max context | model | incidents |
|---|---|---|---|---|---|
(one row per agent from Step 3)

Phase total: <tokens> vs 1.09 B for SP3a phases 0–3 (session 89df1188).
Roster changes: <role: old → new maxTurns / budget>.
```
Fill rows and values from Step 3/4 (no `<…>` left).

- [ ] **Step 6: aios handoff**

In `~/projects/aios/vault/session-handoff.md` replace the 2026-10-08 STOP note with: `2026-10-?? — SP3a resumed under agent governance; Phase 4 done via /phase-run (see claude-setup CALIBRATION.md).` (use the real date); in `~/projects/aios/CLAUDE.md` add under "Závazné": `- Agentic práce: agent governance (claude-setup/packs/agent-governance) — /phase-run, phase header, one commit per phase.`

### Phase 10 gate — Definition of Done

- [ ] code-simplifier over the whole governance pack diff since the spec commit (`simplifier·P10`); tests green.
- [ ] Review panel: `code-reviewer·P10`, `security-reviewer·P10`, `test-analyst·P10` over `git diff 8cca335`.
- [ ] superpowers:verification-before-completion: run and show output of `bun test packs/agent-governance/tests`, `claude plugin test packs/agent-governance/plugins/agent-governor`, `claude plugin validate --strict packs/agent-governance/plugins/agent-governor`.
- [ ] Matej accepts.
- [ ] Commits (two repos, one each):
```bash
cd ~/projects/claude-setup
git add packs/agent-governance
git commit -m "feat(governance): calibrate roster on sp3a"
cd ~/projects/aios
git add vault/session-handoff.md CLAUDE.md
git commit -m "docs(vault): resume sp3a under governance"
```
(The aios Phase 4 code itself is committed by the orchestrator at the end of Step 2 as that phase's single commit, after Matej accepts it.)
- [ ] Vault: log line + `hot.md` entry `## 2026-10-?? — agent governance live` with the calibration totals; add `[[meta/agent-governance]]` page with the pack summary and link it from `~/vault/wiki/index.md`.
