# Profile: power — Obsidian-for-Claude architecture

Superset of `standard.md`. Adds: persistent memory (vaults + indexes),
graphify, caveman mode, a strict Definition of Done + verification pipeline,
enforcement hooks, and agent rules. These sections (adapted to the user's
answers) are generated into `~/.claude/CLAUDE.md`.

## Memory — vault architecture

Two layers of memory, both mandatory to maintain (spec: `packs/context-management/repo-vault.md`):

1. **Global knowledge `~/vault/wiki/`** (claude-obsidian plugin) — cross-project
   knowledge: `wiki/hot.md` (read FIRST, ~500 words), `wiki/index.md` (catalog),
   `wiki/log.md` (append-only, newest on top).
2. **Project vault** — project memory (architecture, decisions, gaps). Mode chosen at setup:
   **sync** (Obsidian Sync) → `~/vault/projects/<project>/`; **repo** → `<repo>/vault/`,
   committed with the code. Same layout in both: `CLAUDE.md` (schema), `_index.md` (master
   MOC), `log.md`, `_templates/`, `raw/`, `wiki/` (overview, architecture, decisions, gaps),
   `output/`, an `_index.md` in every note folder. Created only via `vault-scaffold` or
   `/new-project`; checked by `vault-doctor`. Confidential projects declare a local vault in
   `.claude/vault.json`.

### Memory update rules

- New cross-project insight → global vault (`/save`).
- Project decision/architecture → project vault (`vault-doctor --path` shows where).
- **Commit = vault update (enforced):** every `git commit` needs a `log.md` entry in the
  project vault (+ the note, its folder `_index.md`, master Recent). The
  `vault-commit-guard` hook blocks the commit otherwise; `NO-VAULT` in the message is the
  explicit escape for commits with nothing worth recording.
- **Indexes are mandatory:** after every write, update `wiki/index.md` (global)
  or, in a project vault, the folder `_index.md` + the master `_index.md` Recent list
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

A run (one phase, or several when the user says so) is "done" ONLY after:

1. **Goal first:** acceptance criteria as executable commands (a named test/build passes),
   written in the plan/spec before implementation; acceptance tests are committed first and
   the implementation may not weaken them.
2. **Implementation + tests** per the TDD contract; evidence = the command and its output.
   Don't instruct agents to double-check their own work with another agent — current models
   verify their own work; a second copy of the same task adds cost, not quality.
3. **Gate once per run, at its end:** verify (tests/lint/build with output) → simplifier →
   **one** fresh-context code reviewer (`/code-review` or the code-reviewer role).
   security-reviewer only when the run touches auth, secrets, hooks, CI, migrations or data
   deletion; design-reviewer for UI. Other reviewers on request. At most 3 fix rounds, then
   escalate to the user.
4. **Commit on green** to a feature branch (Conventional Commits) + vault update (enforced by
   `vault-commit-guard`). Agents never commit.
5. **The user's acceptance = merge** to the default branch (squash if one commit is wanted).

**Bounds:** rounds (≤ 3 hand-backs per agent) and the story-point budget only. Never a turn
limit (`maxTurns`, "stop after N turns"), not even in `/goal` conditions.
Sources: Anthropic "Prompting Claude Opus 5", Claude Code best practices, "Harness design for
long-running apps" (one evaluation at the end of a run).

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

See Definition of Done above: executable goal first → TDD → one gate at the end of the run
(verify → simplifier → one fresh-context code reviewer; security review when inputs, auth,
hooks or data are involved) → commit on a feature branch → acceptance = merge.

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
- `vault-commit-guard` (PreToolUse/Bash) — blocks `git commit` when the project vault's
  `log.md` was not updated (escape: `NO-VAULT`).
- `pre-compact-snapshot` (PreCompact) — reminds what must survive compaction (no
  transcript snapshot).
- `session-load` (SessionStart) — loads `~/vault/wiki/hot.md` + the project vault
  `_index.md` + `vault-doctor` findings (in `~/projects`: the `--all` overview); output
  capped at 9 000 bytes because Claude Code shows only a 2 KB preview above 10 000 chars.

## Data

- Large data (datasets, checkpoints, models) → private HuggingFace dataset;
  git holds only code + small artifacts, with a restore guide in the dataset README.
- `.gitignore` before the first commit: venv, cache, builds, data, `.env`.

## Agent governance

Pack `packs/agent-governance/` (constitution: `packs/agent-governance/rules.md`).
Summary for the global CLAUDE.md: hierarchy planner → orchestrator → manager → Matej;
one gate per run (a run = one phase by default, or several phases when Matej says so; ≤ 10 phases per plan);
every agent is its own background session (`agent-spawn`, own worktree, bypass, supervised by
the manager session, rounds via `agent-send` starting at 0, max 3); agents never commit or push
(`agent-merge` commits their worktree and integrates it); overview `agent-tmux` / `agent-board`;
roster roles only, named `<role>-<task>`; model per role; ralph-loop only on Matej's explicit command;
Karpathy principles with loops bounded by rounds and the story-point budget (never by turns).
