# Vault v2 — design (2026-12-13)

## Why

Audit 2026-12-13: four competing vault specs (global `~/vault`, canonical repo vault, legacy
`index.md`, aios ADR 2026-12-06), 2 of 23 projects compliant, memory not actually loaded at
session start (SessionStart output 38.6 KB > 10 000-char hook cap → only a 2 KB preview),
the commit=vault rule was a non-blocking reminder, own skills lost their descriptions in the
overflowing skill listing. The owner decided: the vault mode is chosen **once per user at setup**.

## Goals / non-goals / anti-goals

- Goals: one spec, two modes, same inner layout; memory reliably loaded; violations visible
  every session; vault update enforced at commit time; existing vaults migrated.
- Non-goals: semantic index (qmd, next phase), Obsidian Sync purchase/connection (manual),
  aios core changes for its own runtime vault (`aios/vault-data`).
- Anti-goals: a runtime "mode switch" that lets one project live in two places; blocking
  commits in repos that have no vault; hook output over the cap.

## Modes (chosen at setup, stored in `~/.config/claude-vault/config.json`)

```json
{"mode": "sync", "root": "~/vault", "projects_root": "~/projects"}
```

| mode | where a project's vault lives |
|---|---|
| `sync` (has Obsidian Sync) | `<root>/projects/<project>/` |
| `repo` (no Sync) | `<repo>/vault/`, committed with the code |

Inner layout is identical in both modes (unchanged from `repo-vault.md`): `CLAUDE.md`,
`_index.md`, `log.md`, `_templates/`, `raw/`, `wiki/{overview.md, architecture, decisions,
gaps}`, `output/`, `_index.md` in every folder. In sync mode `<root>` also holds the global
knowledge (`wiki/` with `hot.md`, `index.md`, `log.md` — claude-obsidian layout) and
`projects/_index.md`. `<root>` is a git repo on **one** machine only (Sync never syncs `.git`).

## Resolution (`vault-doctor --path <dir>`, used by every hook)

1. Nearest ancestor (below `$HOME`) with `.claude/vault.json` → project root. Keys: `project`
   (name in the central vault), `path` (explicit vault path, relative to the root — used for
   local exceptions), `reason`.
2. Else the git project root (main worktree for linked worktrees, so `dizertace-em2d` →
   `dizertace`).
3. Else the nearest ancestor inside `projects_root` holding `CLAUDE.md` or `vault/`.
4. Vault = explicit `path` → existing `<root>/vault/` → sync: `<root>/projects/<name>` /
   repo: `<root>/vault`.

An existing `<root>/vault/` in sync mode without a `vault.json` exception is reported as
"not migrated".

**Local exceptions** (client/employer-confidential or personal-finance data never goes to Sync):
such projects keep a local vault declared in `.claude/vault.json` (`path` and/or `reason`; a
marker with only a `reason` is local too). A marker path may not leave the project folder or
point into the synced root (resolution error).

## Components

- `scripts/vaultlib.py` — config, resolution, layout checks, index generation (stdlib only).
- `scripts/vault-scaffold` — unchanged CLI, target now resolved (`--vault PATH` override).
- `scripts/vault-doctor` — `--path` (resolution as JSON), default: check one project,
  `--all` (workspace table), `--fix` (create missing `_index.md` from folder contents, never
  overwrite). One line per finding, exit 1 on errors.
- Hooks:
  - `session-load.sh`: hot.md + resolved vault `_index.md` + doctor findings; in the
    workspace root a compact `--all` table; **hard cap 9 000 chars**; no transcript tails.
  - `vault-commit-guard.sh` (PreToolUse Bash, replaces `vault-commit-reminder.sh`): a
    `git commit` is blocked (exit 2) when the project has an existing vault and its
    `log.md` is neither staged (repo vault) nor modified after the last commit (external
    vault). Escape: `NO-VAULT` in the command. No vault → allowed (vault-doctor reports the missing vault at session start).
  - `pre-compact-snapshot.sh`: keeps only the reminder; no transcript snapshot.
  - `session-persist.sh`: removed (wrote 204 session-end lines into the global knowledge log;
    its learn queue was never processed).
- Setup (`CLAUDE.md` step 7): ask "Obsidian Sync?" → write config, scaffold the root.

## Approaches considered

- A — runtime switch by detecting Sync: rejected, Sync state is not reliably detectable
  from files and projects would live in two places.
- B — always central: rejected by the owner; users without Sync must be able to commit vaults
  to GitHub.
- **C — mode per user at setup (chosen by the owner)**, same layout, explicit local exceptions.

## Plan (one run, one gate)

1. Hooks fix (session-load cap, pre-compact, drop session-persist) — tests first.
2. MCP/plugin/skill-budget cleanup in `~/.claude*` + project scoping.
3. `vaultlib` + `vault-doctor` + scaffold resolution + commit guard — tests first.
4. Docs: `repo-vault.md` → v2 spec, setup step, global CLAUDE.md memory section.
5. Migration of the owner's machine (sync mode): existing repo vaults → `~/vault/projects/<p>`,
   confidential projects declared as local exceptions, `--fix` indexes.
6. **Definition of Done:** code-simplifier → review panel (code-reviewer, security-reviewer,
   test-analyst) → verify (pytest output, fresh-session hook check, `vault-doctor --all`
   clean) → owner accepts → merge `feat/vault-v2` + vault log entry.

Builder's calls (not discussed with the owner): marker file name `.claude/vault.json`, config
path, `NO-VAULT` escape token, 9 000-char cap, no-git reported as info only.
