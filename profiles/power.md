# Profile: power — Obsidian-for-Claude architecture

Superset of `standard.md`. Adds: persistent memory (vaults + indexes),
graphify, caveman mode, a strict Definition of Done + verification pipeline,
enforcement hooks, and agent rules. These sections (adapted to the user's
answers) are generated into `~/.claude/CLAUDE.md`.

## Memory — vault architecture

Two layers of memory, both mandatory to maintain:

1. **Global vault `~/vault`** (claude-obsidian plugin) — cross-project
   knowledge. Structure: `wiki/hot.md` (read FIRST, ~500 words),
   `wiki/index.md` (catalog), `wiki/log.md` (append-only, newest on top).
2. **Repo vault `<repo>/vault/`** — project memory (architecture, decisions,
   gaps), versioned with the repo. Every repeatedly-touched project should have one.
   **One canonical layout for every project** (`packs/context-management/repo-vault.md`):
   `CLAUDE.md` (schema), `_index.md` (master MOC), `log.md`, `_templates/`, `raw/`,
   `wiki/` (overview, architecture, decisions, gaps), `output/`, each folder with `_index.md`.
   Created only via `vault-scaffold <repo>` or `/new-project`, never by hand.

### Memory update rules

- New cross-project insight → global vault (`/save`).
- Project decision/architecture → repo vault, committed with the code.
- **Commit = vault update (mandatory):** every `git commit` must have a matching
  memory update. Repo-specific changes → `<repo>/vault/` + its index + the
  navigation index in the repo's CLAUDE.md. Cross-project changes → global
  `~/vault` (`/save`) + `wiki/index.md`. A commit without the corresponding
  vault/index update is incomplete (the `vault-commit-reminder` hook nudges this).
- **Indexes are mandatory:** after every write, update `wiki/index.md` (global)
  or, in a repo vault, the folder `_index.md` + the master `_index.md` Recent list
  + a `log.md` entry on top.
- Never rely on conversation memory — verify against the vault and primary
  sources (source-of-truth hierarchy: vault → primary documents → docs).
- Fix/delete stale entries when found, not "later".

## Graphify

- `/graphify <path>` → knowledge graph into `graphify-out/` (HTML + JSON +
  Obsidian notes). A hook rebuilds the AST layer on commit automatically;
  refresh the semantic layer with `/graphify . --update` after larger doc changes.
- `graphify-out/notes/` can be ingested into the vault.

## Communication — caveman

The caveman plugin: terse response mode, full technical accuracy. An always-on
`SessionStart` hook re-injects the ruleset every session, so the chosen level
stays active in **every** session until you say "stop caveman" / "normal mode".
Code, commits, security warnings and irreversible-action confirmations are
always written in full.

**Intensity levels** (savings are *output-token* reductions measured by the
plugin; session-level total is smaller, ~14–21%, because input/context dwarf
output):

| Level | What changes | ~Output saving |
|---|---|---|
| **lite** | Drop filler/hedging, keep articles + full sentences. Professional, tight | ~20–35% |
| **full** (default) | Classic caveman: drop articles, fragments OK, short synonyms, no tool-call narration, no decorative tables/emoji | **~65%** (measured avg, range 22–87%) |
| **ultra** | Strip conjunctions when cause/effect stays clear, one word when one enough, state each fact once | ~75–85% |
| **wenyan-\*** | Classical Chinese register (lite/full/ultra), 80–90% char reduction | only if you write Chinese |

Example — "Why does the React component re-render?"
- lite: "Your component re-renders because you create a new object reference each render. Wrap it in `useMemo`."
- full: "New object ref each render. Inline object prop = new ref = re-render. Wrap in `useMemo`."
- ultra: "Inline obj prop, new ref, re-render. `useMemo`."

**Set the persistent default level:** the hook resolves it from
`CAVEMAN_DEFAULT_MODE` env → repo `.caveman/config.json` → user
`~/.config/caveman/config.json` (`{"defaultMode": "<level>"}`). Switch ad-hoc
in a session with `/caveman lite|full|ultra`. Switch off with "stop caveman".

**Caveman must be validated, not assumed.** At setup and on doubt, confirm it
actually works: (1) `claude plugin list` shows `caveman@caveman`; (2)
`~/.config/caveman/config.json` holds the intended `defaultMode`; (3) the
`caveman-activate.js` SessionStart hook emits `CAVEMAN MODE ACTIVE — level:
<chosen>` and writes `~/.claude/.caveman-active`; (4) replies actually come back
terse while code/security/commit output stays full. If the session shows no
banner or replies are verbose, caveman is not active — fix before relying on it.

## Planning

- Non-trivial work: plan first (superpowers: brainstorming → writing-plans),
  then code. Plan = steps, affected files, risks; check off checkpoints as you go.
- **Every plan MUST have the "Definition of Done" pipeline (below) as its last
  step.** Without it a plan is incomplete — write it into the plan explicitly.

## Definition of Done — binding order

A task/plan is "done" ONLY after this sequence completes successfully, not before:

1. **Implementation + tests** per the TDD contract (below).
2. **Commit** the changes (Conventional Commits).
3. **code-simplifier agent** runs ON the commit — simplify while preserving behavior.
4. **superpowers review** (verification-before-completion) runs AFTER code-simplifier.
5. The task is `done` **only when that last superpowers review has run and passed.**

The order is binding: **code-simplifier → superpowers review → done.**
Never mark a task/plan complete before step 5. This step belongs in EVERY plan.

Additionally as needed: `/code-review` on the diff (large changes → higher effort
level, or `ultra` for cloud multi-agent), `/security-review` for changes touching
inputs, auth, or data.

### Multi-perspective verify (hard/critical changes)

BEFORE step 4, spawn parallel **skeptic sub-agents**, each from a different lens —
factual correctness, security, consistency with existing code/decisions,
redundancy/duplication. Independent verification beats a single linear pass.
Resolve findings before the superpowers review.

## TDD / testing contract

- For code: **test first** — RED (test fails) → GREEN (minimal implementation) →
  REFACTOR. Only then extend.
- When a test fails, **fix the implementation, not the test** (unless the test
  itself is provably wrong).
- Before "done": **run tests/build and show the output** — don't claim "done"
  without evidence.
- Coverage: cover the critical paths (unit + integration; e2e for user flows).
  Research/script code: at least a smoke test + a reproducible run (seed, pinned deps).

## Review pipeline (recap, before merge/completion)

1. Implement with tests → commit.
2. **code-simplifier** on the commit.
3. **superpowers review** — the final gate; done only on success.
4. `/security-review` when inputs/auth/data are involved.

## Agents & machine resources

- **Agent spawning must not exhaust machine memory:** don't parallelize heavy
  processes (GB uploads, builds, indexing) — run them sequentially, with limits.
- Long/heavy jobs: `systemd-run --user -p MemoryMax=…` (Linux) or at least
  `nohup` + a bounded worker count; the process must survive a session crash and
  must not kill the session (the OOM killer targets the terminal's whole cgroup).
- Use sub-agents for reading/research (cheap), not en masse for heavy execution.
- Before spawning multiple agents: estimate RAM/context impact; when in doubt, one.

## Enforcement hooks (installed into ~/.claude/hooks + settings.json)

Deterministic hooks turn advisory rules into guaranteed ones (see `claude/hooks/`):

- `git-secret-scan` (PreToolUse/Bash) — blocks `git push` if the outgoing diff
  contains likely secrets.
- `vault-commit-reminder` (PostToolUse/Bash) — after `git commit`, injects the
  commit=vault-update + Definition-of-Done reminder.
- `pre-compact-snapshot` (PreCompact) — snapshots the transcript and preserves the
  active plan/decisions across auto-compaction.
- `session-load` (SessionStart) — loads `~/vault/wiki/hot.md` + the repo vault
  index (`vault/_index.md`, legacy `vault/index.md`) + the last snapshot into context.
- `session-persist` (SessionEnd) — prepends a session marker to the vault log and
  queues `~/.claude/learn-queue.md` for pattern extraction (continuous learning).

## Data

- Large data (datasets, checkpoints, models) → private HuggingFace dataset;
  git holds only code + small artifacts, with a restore guide in the dataset README.
- `.gitignore` before the first commit: venv, cache, builds, data, `.env`.

## Agent governance

Pack `packs/agent-governance/` (constitution: `packs/agent-governance/rules.md`).
Summary for the global CLAUDE.md: hierarchy planner → orchestrator → manager → Matej;
one gate and one commit per run (a run = one phase by default, or several phases when Matej says so; ≤ 10 phases per plan); agents never commit; roster roles only,
named `<role>·<task>`; model per role; ralph-loop only on Matej's explicit command;
Karpathy principles with loops bounded by maxTurns and the phase budget.
