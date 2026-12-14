# Agent Sessions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every governance agent runs as its own native Claude Code background session (own worktree, bypass, supervised by the manager session), shown in tmux and in the governor pane, with the same feed in aios — shipped in the agent-governance pack, the setup, Matej's machine and aios.

**Architecture:** Bun/TypeScript CLIs in `packs/agent-governance/bin/` (`agent-spawn`, `agent-send`, `agent-merge`, `agent-board`, `agent-meter`, `agent-tmux`) share one run-state module; bash hooks guard agent sessions; `agent-meter` is the host-side collector (OTLP/HTTP JSON receiver + `claude agents --json` poller) that feeds the board, the governor pane and aios core over HTTP (aios runs in Docker and cannot call `claude` itself). `/phase-run` becomes a manager skill; the subagent engine is retired.

**Tech Stack:** Bun 1.x + TypeScript (CLIs, mod), bash + jq (hooks), tmux 3.8, Claude Code 2.1.332 agent view (`claude --bg`, `claude agents --json`), OpenTelemetry OTLP/HTTP JSON, aios: FastAPI + Pydantic (core), React + TS + Vitest + MSW (shell).

**Spec:** `docs/superpowers/specs/2026-12-13-agent-sessions-design.md`

## Global Constraints

- Agents: `claude --bg --worktree <role>-<task> --name <role>-<task> --agent <role> --permission-mode bypassPermissions`; never agent teams, never in-process subagents for roster roles.
- Session name = `<role>-<task>` (hyphen, not `·`); branch = `worktree-<role>-<task>`.
- Rounds: spawn brief = round 0; each `agent-send` +1; max 3 re-briefs; owner prompts in attach panes never count.
- Story points: 1 SP = 250 000 tokens; pause (`claude stop`) at 1.6× the task's points; no turn limits anywhere.
- At most 4 concurrent agent sessions; writers' `allowed_paths` never overlap; at most 3 attention panes, each ≥ 80×20.
- Agents commit only to their own worktree branch, never push, never open PRs, never spawn agents; the manager squash-merges after the gate.
- Gate once per run, at its end: verify → simplifier → one code-reviewer; security-reviewer for hooks/launcher/telemetry/API auth; design-reviewer for aios UI; ≤ 3 fix rounds.
- Never parse `~/.claude/projects/*.jsonl` or `~/.claude/jobs/` in shipped code; session state only from `claude agents --json`, hooks, OTLP and run-state files.
- JS/TS = Bun; aios shell = Atomic Design (organism + page wiring, data only in pages), types only generated from OpenAPI.
- Commit = vault update (`vault-commit-guard`), Conventional Commits, no AI attribution.

## Review Focus

1. Two managers or a crashed launcher leave `sessions.json` half-written → writes are atomic (tmp + rename) and a stale record (session gone from `claude agents --json`) shows as `lost`, not `running`. Test in Task 2.
2. A task name with spaces/slashes/`·` or an existing worktree of the same name → `agent-spawn` slugs the name and refuses a duplicate with a clear message. Test in Task 2.
3. `agent-meter` down or aios unreachable → sessions keep working, board shows spend `?`, forwarder retries without blocking. Test in Task 6.
4. Agent writes through Bash (`echo > ../other/file`, `sed -i`) outside its paths → `agent-guard` blocks redirections/`-i` edits to paths outside `allowed_paths` as well as Edit/Write. Test in Task 4.
5. Merge of a branch whose base moved → `agent-merge` refuses on conflict, leaves the feature branch clean and reports the files. Test in Task 5.

---

## Phase 1 — Sessions, rounds, guards

```yaml
plan: docs/superpowers/plans/2026-12-13-agent-sessions.md
phase: 1
name: sessions-rounds-guards
tasks: [1, 2, 3, 4, 5]
task_titles: {"1": "delivery spike", "2": "state + agent-spawn", "3": "agent-send rounds", "4": "agent hooks", "5": "agent-merge"}
story_points: {"1": 2, "2": 5, "3": 3, "4": 5, "5": 3}
budget_tokens: 4500000
role_budgets: {implementer: 3500000, simplifier: 300000, code-reviewer: 400000, security-reviewer: 300000}
fix_rounds_max: 3
gate: [verify, simplifier, code-reviewer, security-reviewer]
allowed_paths: {"1": ["packs/agent-governance/docs/research/"], "2": ["packs/agent-governance/bin/", "packs/agent-governance/tests/bin/"], "3": ["packs/agent-governance/bin/", "packs/agent-governance/tests/bin/"], "4": ["packs/agent-governance/hooks/", "packs/agent-governance/tests/hooks/", "claude/hooks/vault-commit-guard.sh", "scripts/tests/"], "5": ["packs/agent-governance/bin/", "packs/agent-governance/tests/bin/"]}
verify_cmd: "cd packs/agent-governance && bun test ./tests && cd ../.. && uvx pytest -q scripts/tests"
approved_by_matej: true
```

### Task 1: Delivery spike (decides how `agent-send` talks to a session)

**Files:**
- Create: `packs/agent-governance/docs/research/2026-12-14-session-delivery.md`

- [ ] **Step 1:** In a throwaway git repo under `~/projects/.spike-*` (trust it, delete it afterwards), start `claude --bg --worktree t --name t --agent mechanic --permission-mode bypassPermissions "<brief>"` and verify, one line each with the observed output: (a) `claude --bg --resume <sessionId> "<msg>"` continues the same session and worktree; (b) a background session can `SendMessage` to the interactive manager and vice versa; (c) Notification/UserPromptSubmit hook payload fields (`session_id`, `cwd`, name?) inside a background session; (d) how to start it without Remote Control (flag or setting); (e) whether the governor mod loads (probe: a Bash command matching its guard).
- [ ] **Step 2:** Write the note: chosen delivery path for `agent-send` (prefer (a); fall back to (b)), the RC switch, the payload fields Task 4 relies on. Delete the spike repo and its trust entry.

### Task 2: Run state + `agent-spawn`

**Files:**
- Create: `packs/agent-governance/bin/lib/state.ts`, `packs/agent-governance/bin/agent-spawn.ts`
- Test: `packs/agent-governance/tests/bin/state.test.ts`, `packs/agent-governance/tests/bin/agent-spawn.test.ts`

**Interfaces:**
- Produces (`bin/lib/state.ts`):
  - `type SessionRecord = { name: string; role: string; task: string; sessionId: string; worktree: string; branch: string; storyPoints: number; round: number; status: 'running' | 'paused' | 'done' | 'merged' | 'failed' | 'lost'; ownerInterventions: number; allowedPaths: string[]; startedAt: string }`
  - `const SESSIONS_FILE = '.superpowers/runs/sessions.json'` (shape `{ run: string; sessions: Record<string, SessionRecord> }`)
  - `readState(root: string): RunState`, `writeState(root: string, s: RunState): void` (atomic tmp + rename), `sessionName(role: string, task: string): string` (slug: lowercase, `[^a-z0-9]+` → `-`), `pathsOverlap(a: string[], b: string[]): boolean` (glob-prefix comparison).
- Produces (CLI): `agent-spawn <role> <task> --brief <file> [--paths <glob>…] [--points <n>]` → stdout `<name>`; exit 0 spawned, 1 refused (limit/overlap/duplicate/unknown role), 2 usage. Spawn command from Global Constraints; brief = file text + governance footer (allowed paths, ≤ 3 rounds, never push/PR/spawn, write the report to `.claude/agent-report.json` `{status, summary, files, tests, concerns}` in the worktree, questions to `.claude/agent-question.md` then stop). Writes `<worktree>/.claude/agent.json` `{role, task, name, allowedPaths, root}`. Injectable `runClaude` for tests.

- [ ] **Step 1: Write the failing tests** — `state.test.ts`: `writeState` then `readState` round-trips; `sessionName('implementer', 'T 17/a·b') === 'implementer-t-17-a-b'`; `pathsOverlap(['src/a/'], ['src/a/b.ts']) === true`, `pathsOverlap(['src/a/'], ['src/b/']) === false`. `agent-spawn.test.ts` (fake `runClaude`, temp git repo): spawns with the exact argv from Global Constraints; footer contains "never push" and the paths; refuses a 5th running session (exit 1, "4 agents"); refuses overlapping writer paths (exit 1, "overlap"); refuses a duplicate name; unknown role (no `~/.claude/agents/<role>.md`) exits 1.
- [ ] **Step 2:** Run `bun test ./tests/bin` → FAIL (modules missing).
- [ ] **Step 3:** Implement `state.ts` and `agent-spawn.ts`.
- [ ] **Step 4:** Run `bun test ./tests/bin` → PASS.
- [ ] **Step 5:** Commit `feat(governance): agent-spawn and run state` (vault log first).

### Task 3: `agent-send` and rounds

**Files:**
- Create: `packs/agent-governance/bin/agent-send.ts`
- Test: `packs/agent-governance/tests/bin/agent-send.test.ts`

**Interfaces:**
- Consumes: `readState`, `writeState`, `SessionRecord` (Task 2); delivery path from Task 1.
- Produces: `agent-send <name> (--message <text> | --file <f>)` → exit 0 delivered (round+1), 3 refused (would be round 4; prints "round limit: decide or ask Matej"), 1 unknown/finished session.

- [ ] **Step 1: Failing tests:** round goes 0→1→2→3 over three sends; the 4th exits 3 and leaves round 3; delivery argv matches Task 1's choice; a `merged` session exits 1.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(governance): agent-send with round limit`.

### Task 4: Agent hooks (guard, intervention, attention) + vault guard skip

**Files:**
- Create: `packs/agent-governance/hooks/agent-guard.sh` (PreToolUse), `packs/agent-governance/hooks/agent-intervention.sh` (UserPromptSubmit), `packs/agent-governance/hooks/agent-attention.sh` (Notification)
- Modify: `claude/hooks/vault-commit-guard.sh` (exit 0 when the current branch matches `worktree-*`)
- Test: `packs/agent-governance/tests/hooks/agent-hooks.test.ts`, `scripts/tests/test_vault_v2.py` (new test)

**Interfaces:**
- Consumes: `<worktree>/.claude/agent.json` (Task 2); hook payload fields from Task 1.
- Produces: all three hooks are no-ops (exit 0, no output) unless `cwd` is inside a directory with `.claude/agent.json`. `agent-guard`: exit 2 for `git push`, `gh pr create`, `agent-spawn`, `claude --bg`, Edit/Write/NotebookEdit outside `allowedPaths`, and Bash redirection (`>`, `>>`, `tee`) or `sed -i` targeting paths outside `allowedPaths`; `git commit` allowed. `agent-intervention`: increments `ownerInterventions` in the root's `sessions.json` and appends `{ts, name, prompt}` to `.superpowers/runs/events.jsonl`. `agent-attention`: appends `{ts, name, kind}` to `events.jsonl`; when `$TMUX` is set and fewer than 3 attention panes exist, `tmux split-window -h -l 80 "claude attach <name>"` (pane title `agent:<name>`).

- [ ] **Step 1: Failing tests:** each blocked case exits 2 with a reason; `git commit -m x` exits 0; edit inside paths exits 0; any input outside an agent worktree exits 0 silently; intervention increments the counter and never the round; attention without `$TMUX` only logs; `test_commit_guard_skips_agent_worktree_branches` (branch `worktree-implementer-t1`, stale log → exit 0).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run `bun test ./tests/hooks` and `uvx pytest -q scripts/tests` → PASS.
- [ ] **Step 5:** Commit `feat(governance): agent session hooks`.

### Task 5: `agent-merge`

**Files:**
- Create: `packs/agent-governance/bin/agent-merge.ts`
- Test: `packs/agent-governance/tests/bin/agent-merge.test.ts`

**Interfaces:**
- Consumes: `SessionRecord` (Task 2).
- Produces: `agent-merge <name> [--into <branch>]` (default: current branch of the root) → `git merge --squash worktree-<name>` + commit `feat(<task>): <summary from agent-report.json>` + `claude rm <id>`; status `merged`. Exit 1 on conflict after `git merge --abort`/reset of the index, printing the conflicting files; refuses when the root has uncommitted changes.

- [ ] **Step 1: Failing tests** (temp repo, fake `claude rm`): clean merge produces one commit with the report summary and status `merged`; conflict exits 1, root tree clean, files listed; dirty root refused.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat(governance): agent-merge`.

## Phase 2 — Spend meter

```yaml
plan: docs/superpowers/plans/2026-12-13-agent-sessions.md
phase: 2
name: agent-meter
tasks: [6, 7]
task_titles: {"6": "meter receiver + poller", "7": "telemetry env + pause"}
story_points: {"6": 5, "7": 3}
budget_tokens: 2000000
role_budgets: {implementer: 1500000, simplifier: 150000, code-reviewer: 200000, security-reviewer: 150000}
fix_rounds_max: 3
gate: [verify, simplifier, code-reviewer, security-reviewer]
allowed_paths: {"6": ["packs/agent-governance/bin/", "packs/agent-governance/tests/bin/"], "7": ["packs/agent-governance/bin/", "packs/agent-governance/tests/bin/", "packs/agent-governance/install.sh"]}
verify_cmd: "cd packs/agent-governance && bun test ./tests"
approved_by_matej: true
```

### Task 6: `agent-meter` (OTLP receiver, poller, forwarder)

**Files:**
- Create: `packs/agent-governance/bin/agent-meter.ts`, `packs/agent-governance/bin/lib/meter.ts`
- Test: `packs/agent-governance/tests/bin/meter.test.ts`

**Interfaces:**
- Produces: `agent-meter serve [--port 4318] [--forward <url>] [--token-file <f>]` — `Bun.serve` on 127.0.0.1 only; `POST /v1/metrics` and `/v1/logs` (OTLP/HTTP JSON) sum `claude_code.token.usage` per `session.id` into `~/.claude/agent-meter/<sessionId>.json` `{sessionId, tokens, costUsd, updatedAt}`; every 5 s polls `claude agents --json --all` into `~/.claude/agent-meter/agents.json`; forwards `{agents, meters}` to `--forward` with `Authorization: Bearer <token>` (retry with backoff, never blocks receiving). `agent-meter status <sessionId>` prints the JSON. `lib/meter.ts`: `sumTokens(otlp: unknown): Record<string, number>`, `spState(tokens: number, points: number): 'ok' | 'over'` (over at > 1.6 × points × 250 000).

- [ ] **Step 1: Failing tests:** `sumTokens` on a fixture OTLP payload (two sessions, input+output+cache types) returns the right totals; `spState(400_001, 1) === 'over'`, `spState(400_000, 1) === 'ok'`; server binds 127.0.0.1 only; forwarder target down → receive still returns 200 and the meter file is written.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Commit `feat(governance): agent-meter`.

### Task 7: Telemetry env + pause at 1.6×

**Files:**
- Modify: `packs/agent-governance/install.sh` (adds to `~/.claude/settings.json` `env`: `CLAUDE_CODE_ENABLE_TELEMETRY=1`, `OTEL_METRICS_EXPORTER=otlp`, `OTEL_LOGS_EXPORTER=otlp`, `OTEL_EXPORTER_OTLP_PROTOCOL=http/json`, `OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318`; installs a launchd agent `com.claude-setup.agent-meter` on macOS / a systemd user unit on Linux)
- Create: `packs/agent-governance/bin/agent-enforce.ts` (one pass: for each `running` session over budget → `claude stop <id>`, status `paused`, event `over-budget`)
- Test: `packs/agent-governance/tests/bin/agent-enforce.test.ts`

- [ ] **Step 1: Failing tests:** over-budget session is stopped once and marked `paused`; ok session untouched; missing meter file = no action.
- [ ] **Step 2–4:** FAIL → implement → PASS. `agent-meter serve` calls `agent-enforce` after each poll.
- [ ] **Step 5:** Commit `feat(governance): telemetry and budget pause`.

## Phase 3 — CLI overview

```yaml
plan: docs/superpowers/plans/2026-12-13-agent-sessions.md
phase: 3
name: board-and-tmux
tasks: [8, 9]
task_titles: {"8": "agent-board", "9": "agent-tmux"}
story_points: {"8": 3, "9": 5}
budget_tokens: 2000000
role_budgets: {implementer: 1500000, simplifier: 150000, code-reviewer: 200000}
fix_rounds_max: 3
gate: [verify, simplifier, code-reviewer]
allowed_paths: {"8": ["packs/agent-governance/bin/", "packs/agent-governance/tests/bin/"], "9": ["packs/agent-governance/bin/", "packs/agent-governance/tests/bin/"]}
verify_cmd: "cd packs/agent-governance && bun test ./tests"
approved_by_matej: true
```

### Task 8: `agent-board`

**Files:** Create `packs/agent-governance/bin/agent-board.ts`; Test `packs/agent-governance/tests/bin/agent-board.test.ts`

**Interfaces:**
- Consumes: `readState` (Task 2), meter files (Task 6), `claude agents --json --cwd <root>`.
- Produces: `agent-board [--json] [--watch <s>]`; `--json` → `BoardRow[]` with `BoardRow = { name: string; role: string; task: string; state: string; waitingFor: string | null; round: number; spSpent: number | null; spTotal: number; status: SessionRecord['status']; branch: string; lastReport: string | null; interventions: number }`. Table columns in that order, fits 80 columns (truncate `lastReport`).

- [ ] **Step 1: Failing tests:** joins state + agents + meter into rows; session missing from `claude agents` → status `lost`; meter missing → `spSpent: null` rendered `?`; table width ≤ 80.
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5:** Commit `feat(governance): agent-board`.

### Task 9: `agent-tmux`

**Files:** Create `packs/agent-governance/bin/agent-tmux.ts`; Test `packs/agent-governance/tests/bin/agent-tmux.test.ts`

**Interfaces:**
- Produces: `agent-tmux [--root <dir>]` → tmux session `agents-<project>`: left pane `claude` (manager, ≥ 50 % width), right top `agent-board --watch 3`, `status-right` = `#(agent-board --json | jq …)` working/blocked/done counts; attaches when already running. Uses injectable `tmux` runner.

- [ ] **Step 1: Failing tests:** exact tmux argv sequence for a fresh session; reuse when `has-session` succeeds; refuses when `$TMUX` points at a different session (prints the attach command).
- [ ] **Step 2–4:** FAIL → implement → PASS. **Step 5:** Commit `feat(governance): agent-tmux layout`.

## Run 3 goal (set 2026-12-14, acceptance as commands)

Phases 4, 5, 7 + filetree mod (`docs/superpowers/plans/2026-12-14-filetree-mod.md`). Done when, on
`feat/run3-governor-filetree` (claude-setup) and `feat/agent-sessions-module` (aios, from `feat/shell-foundation`):
- `cd packs/agent-governance && bun test ./tests` → 0 fail
- `cd packs/agent-governance/plugins/agent-governor && claude plugin test .` → 0 fail (governor 0.2.0: Agents pane from `agent-board --json`; roster roles via the Agent tool denied with the `agent-spawn` hint; no Files pane)
- `cd mods/filetree && claude plugin test .` → 0 fail; `claude plugin validate mods/filetree` passes
- `ls packs/agent-governance/workflows/phase-run.js` fails (retired); `grep -rn maxTurns packs/agent-governance` → nothing; `skills/phase-run/SKILL.md` present
- aios: `make test` → 0 fail; `make codegen-check` ok; `cd apps/shell && bun run check` ok
- gate per repo: simplifier, code-reviewer, security-reviewer (governor hooks; aios ingest auth), design-reviewer (filetree, aios panel); ≤ 3 fix rounds
- commits on the feature branches + vault logs; merge/push only after Matej's OK

Execution notes (rulings): agents cannot run `claude …` (permissions deny) nor Docker (`~/.docker` denyRead) — they run
`bun test` (governor/filetree via the bun shim) and DB-free pytest; the manager runs `claude plugin test` and `make test`.
Task 16 (meter forward + smoke) is done by the manager (crosses both repos, needs the running stack).

## Phase 4 — Governor pane from sessions

```yaml
plan: docs/superpowers/plans/2026-12-13-agent-sessions.md
phase: 4
name: governor-sessions
tasks: [10]
task_titles: {"10": "governor reads sessions"}
story_points: {"10": 5}
budget_tokens: 1300000
role_budgets: {implementer: 1000000, simplifier: 100000, code-reviewer: 200000}
fix_rounds_max: 3
gate: [verify, simplifier, code-reviewer]
allowed_paths: {"10": ["packs/agent-governance/plugins/agent-governor/"]}
verify_cmd: "cd packs/agent-governance/plugins/agent-governor && claude plugin test ."
agent_test_cmd: "cd packs/agent-governance/plugins/agent-governor && bun test"  # agents may not run `claude`; host tests run by the manager
approved_by_matej: true  # Matej 2026-12-14: "rozjeď ty zbylé fáze, setni goal a dobuilduj"
```

### Task 10: Governor reads sessions; roster subagents denied

**Files:**
- Create: `plugins/agent-governor/src/sessions.ts`
- Modify: `src/models/agents.ts`, `src/ui/organisms/AgentsPane.ts`, `src/ui/organisms/OverviewPane.ts`, `hooks/register.ts`; remove the Files pane, the `/files` command, the files section of the Overview pane and `src/models/files.ts` (replaced by `mods/filetree`, plan `2026-12-14-filetree-mod.md`) (`agent.spawn`: deny roster roles with "run `agent-spawn <role> <task>` instead"), bump `.claude-plugin/plugin.json` to 0.2.0
- Test: `plugins/agent-governor/tests/sessions.test.ts`

**Interfaces:**
- Consumes: `agent-board --json` → `BoardRow[]` (Task 8) via `$.process.run`, refreshed every 3 s while a pane is open.
- Produces: `loadSessions(run: (cmd: string[]) => Promise<string>): Promise<BoardRow[]>`; AgentsPane rows show name, state, round `n/3`, SP `spent/total`, status chip.

- [ ] **Step 1: Failing tests:** `loadSessions` parses fixture JSON; malformed output → `[]` plus a one-line error row; `agent.spawn` of `implementer` is denied with the `agent-spawn` hint; non-roster built-ins (`Explore`, `general-purpose`) are not denied.
- [ ] **Step 2–4:** FAIL → implement → PASS (`claude plugin test .`). **Step 5:** Commit `feat(governance): governor pane from sessions`.

## Phase 5 — `/phase-run` as a session-orchestrating skill

```yaml
plan: docs/superpowers/plans/2026-12-13-agent-sessions.md
phase: 5
name: phase-run-sessions
tasks: [11]
task_titles: {"11": "phase-run skill"}
story_points: {"11": 8}
budget_tokens: 2000000
role_budgets: {implementer: 1500000, simplifier: 150000, code-reviewer: 300000}
fix_rounds_max: 3
gate: [verify, simplifier, code-reviewer]
allowed_paths: {"11": ["packs/agent-governance/skills/phase-run/", "packs/agent-governance/workflows/", "packs/agent-governance/plugins/agent-governor/src/", "packs/agent-governance/tests/"]}
verify_cmd: "cd packs/agent-governance && bun test ./tests && cd plugins/agent-governor && claude plugin test ."
approved_by_matej: true  # Matej 2026-12-14: "rozjeď ty zbylé fáze, setni goal a dobuilduj"
```

### Task 11: `phase-run` skill; subagent engine retired

**Files:**
- Create: `packs/agent-governance/skills/phase-run/SKILL.md` (manager procedure), `packs/agent-governance/tests/skill-phase-run.test.ts`
- Delete: `packs/agent-governance/workflows/phase-run.js`; governor `ledger.ts`, `watchdog.ts`, `packet.ts`, `decide.ts`, `manager.ts` and their tests where nothing else imports them (`paper-review.js` keeps its own path until a later plan)

**Interfaces:**
- Consumes: all CLIs above.
- Produces: the skill's numbered procedure: (1) read `.superpowers/runs/current-phase.json`, refuse unless `approved_by_matej: true`; (2) per task write a brief file, `agent-spawn` with the task's paths and points (≤ 4 at once, writers never overlap); (3) Monitor `agent-board --json` until each session is `done`/`blocked`/`paused`; questions → answer with `agent-send` (round rules), blocked/paused/4th round → ask Matej; (4) read each `agent-report.json`, `agent-merge` into the run's feature branch; (5) gate: run `verify_cmd`, then spawn `simplifier` and `code-reviewer` (+ `security-reviewer`/`design-reviewer` per header `gate`) as sessions on the feature branch, ≤ 3 fix rounds via one `fixer` session; (6) vault log + commit; (7) report to Matej, acceptance = merge.

- [ ] **Step 1: Failing test:** `skill-phase-run.test.ts` asserts the SKILL.md frontmatter (`name: phase-run`, description mentions sessions), that every CLI named in it exists in `bin/`, and that no file in the pack still references `workflows/phase-run.js` or "maxTurns".
- [ ] **Step 2–4:** FAIL → write skill, delete retired files, fix imports → PASS.
- [ ] **Step 5:** Commit `feat(governance): phase-run runs agent sessions`.

## Phase 6 — Docs, setup, Matej's machine

```yaml
plan: docs/superpowers/plans/2026-12-13-agent-sessions.md
phase: 6
name: install-and-docs
tasks: [12, 13]
task_titles: {"12": "docs + install", "13": "install on Matej's Mac + smoke"}
story_points: {"12": 3, "13": 3}
budget_tokens: 1500000
role_budgets: {implementer: 1100000, simplifier: 100000, code-reviewer: 200000, security-reviewer: 100000}
fix_rounds_max: 3
gate: [verify, simplifier, code-reviewer, security-reviewer]
allowed_paths: {"12": ["packs/agent-governance/rules.md", "packs/agent-governance/install.sh", "packs/agent-governance/install.md", "packs/agent-governance/agents/", "CLAUDE.md", "profiles/power.md", "packs/context-management/templates/project-CLAUDE.md", "claude-setup.md", "README.md"], "13": ["packs/agent-governance/docs/"]}
verify_cmd: "cd packs/agent-governance && bun test ./tests && bash install.sh --target $(mktemp -d)"
approved_by_matej: true
```

### Task 12: Docs + installer

- [ ] `rules.md`: Agents section → sessions (launcher, names, worktrees, bypass, manager supervises, commits on own branch, rounds from 0, attention panes, owner interventions); role output contract → `agent-report.json`; remove `isCommitCommand` deny for agent branches from the rules text.
- [ ] `install.sh`: link `bin/*` into `~/.local/bin` (`agent-spawn` … `agent-tmux`), copy `skills/phase-run/` into `~/.claude/skills/`, add the three hooks to `~/.claude/settings.json`, telemetry env (Task 7), meter service; `--target` mode for tests writes nothing outside the target.
- [ ] Setup `CLAUDE.md` step 7b, `profiles/power.md`, global summary text, project template: "agents = background sessions via `agent-spawn`; overview `agent-tmux` / `agent-board`".
- [ ] Test (`tests/install.test.ts`): `install.sh --target <tmp>` creates the links and settings entries in `<tmp>` only. Commit `docs(governance): agent sessions setup`.

### Task 12a: Deferred minors from the phase 1–3 gate (added 2026-12-14, Matej)

- vault-commit-guard skips `worktree-*` branches only inside agent sessions (`CLAUDE_CODE_AGENT` set).
- agent-board strips control characters from agent-controlled text.
- agent-meter: Host header must be loopback; cumulative key includes `model`; poll errors logged; forwarder backs off; https required unless loopback; no forwarding without a token; drop `OTEL_LOGS_EXPORTER`.
- agent-merge: keeps the user's git identity, stops a running session first, undoes `--into` on failure, cleans a failed commit, slugs the scope.
- install.sh: plist/systemd generated with escaping and the forward flags; meter dir 0700, token file 0600.
Each item: failing test first, then the fix.

### Task 12b: Sandbox for agent sessions (added 2026-12-14)

- `SESSION_SETTINGS` gains the Claude Code sandbox (writes confined to the worktree + the repo's `.git`, no escape hatch, network allow-list without GitHub push); verified in the Task 13 smoke (a write outside the worktree via python is refused by the OS).

### Task 13: Install on Matej's Mac + end-to-end smoke

- [ ] Run `bash packs/agent-governance/install.sh`; restart note for the governor 0.2.0.
- [ ] Smoke in a scratch repo under `~/projects/.smoke-sessions` (trusted, deleted afterwards): approved header with 2 tasks → `/phase-run` → 2 sessions visible in `agent-tmux` board and governor pane, one `agent-send`, meter shows spend, both merged, gate runs, commit lands. Record commands + outputs in `packs/agent-governance/docs/research/2026-12-14-sessions-smoke.md`.

## Phase 7 — aios sessions module (repo `~/projects/aios`)

```yaml
plan: docs/superpowers/plans/2026-12-13-agent-sessions.md
phase: 7
name: aios-agent-sessions
tasks: [14, 15, 16]
task_titles: {"14": "core ingest + API", "15": "shell sessions panel", "16": "meter forward + smoke"}
story_points: {"14": 5, "15": 5, "16": 2}
budget_tokens: 3000000
role_budgets: {implementer: 2000000, designer: 500000, simplifier: 150000, code-reviewer: 200000, security-reviewer: 100000, design-reviewer: 100000}
fix_rounds_max: 3
gate: [verify, simplifier, code-reviewer, security-reviewer, design-reviewer]
allowed_paths: {"14": ["/Users/matej/projects/aios/apps/core/src/aios_core/api_agent_sessions.py", "/Users/matej/projects/aios/apps/core/src/aios_core/api.py", "/Users/matej/projects/aios/apps/core/tests/test_api_agent_sessions.py", "/Users/matej/projects/aios/packages/shared-ts/"], "15": ["/Users/matej/projects/aios/apps/shell/src/"], "16": ["/Users/matej/projects/aios/docs/", "/Users/matej/projects/claude-setup/packs/agent-governance/install.sh"]}
verify_cmd: "cd /Users/matej/projects/aios && make test && make codegen-check && cd apps/shell && bun run check"
approved_by_matej: true  # Matej 2026-12-14: "rozjeď ty zbylé fáze, setni goal a dobuilduj"
```

### Task 14: Core — ingest + read API

**Files:** Create `apps/core/src/aios_core/api_agent_sessions.py`; Modify `apps/core/src/aios_core/api.py` (include router); Test `apps/core/tests/test_api_agent_sessions.py`; regenerate `packages/shared-ts` via `make codegen`.

**Interfaces:**
- Produces: Pydantic `AgentSession` (fields of `BoardRow` from Task 8 + `kind`, `cwd`, `updatedAt`), `POST /api/v0/agent-sessions/ingest` (Bearer token from settings key `agent_meter_token`, body `{agents: [...], meters: {...}}`, stores the latest snapshot in memory), `GET /api/v0/agent-sessions` → `list[AgentSession]` (existing session auth). Values rendered as text only; no prompt text stored (interventions are counts).
- [ ] Tests first: ingest without/with wrong token → 401; valid ingest then GET returns rows; GET unauthenticated → 401; payload over 256 KB → 413; prompt fields are dropped. FAIL → implement → PASS (`make test`, `make codegen-check`). Commit `feat(core): agent sessions feed`.

### Task 15: Shell — sessions panel

**Files:** Create `apps/shell/src/components/organisms/AgentSessionsPanel/{AgentSessionsPanel.tsx,AgentSessionsPanel.test.tsx,index.ts}`; wire a section in `apps/shell/src/pages/EnginePage.tsx` (data hook only in the page); MSW handler + fixture.

**Interfaces:** `AgentSessionsPanel({ sessions: AgentSession[] })` — presentational, tokens only; rows: name, role, state chip, round `n/3`, SP bar `spent/total`, last report; empty state "No agent sessions". Apple-design checks apply (design-reviewer).
- [ ] Tests first (renders rows, `?` for unknown spend, empty state, state chip text) → implement → `bun run check` PASS. Commit `feat(shell): agent sessions panel`.

### Task 16: Meter → aios forward + smoke

- [ ] `install.sh`: optional `AIOS_URL` + token file → meter service started with `--forward $AIOS_URL/api/v0/agent-sessions/ingest`.
- [ ] Smoke: `make up`, start meter with forward, spawn one agent in a scratch repo, panel shows it within 10 s; notes in `aios/docs/setup/agent-sessions.md`. Commit `docs(aios): agent sessions setup`.

## Definition of Done (whole plan)

- [ ] Acceptance commands per phase (`verify_cmd` above) written before implementation and green.
- [ ] One gate per run at its end: verify → simplifier → one code-reviewer (+ security-reviewer / design-reviewer per header), ≤ 3 fix rounds.
- [ ] Commits on feature branches `feat/agent-sessions` (claude-setup) and `feat/agent-sessions` (aios) with vault log entries; nothing pushed.
- [ ] Matej accepts each run = merge into the default branch.
