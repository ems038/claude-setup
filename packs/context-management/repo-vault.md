# Project vault — v2 (mandatory for every project)

Design and reasoning: `docs/superpowers/specs/2026-12-13-vault-v2-design.md`.

## Two modes, chosen once per user at setup

`~/.config/claude-vault/config.json` → `{"mode": "sync"|"repo", "root": "~/vault", "projects_root": "~/projects"}`

| mode | for whom | a project's vault |
|---|---|---|
| `sync` | has Obsidian Sync | `~/vault/projects/<project>/` — one Obsidian vault, synced to every device |
| `repo` | no Sync | `<repo>/vault/` — committed with the code (shareable on GitHub) |

The **inner layout is identical** in both modes:

```
<vault>/
├── CLAUDE.md      # schema: layers, routing, index rule, log format, front matter, naming, data
├── _index.md      # master MOC: "Recent" (newest first, max 10) + folder table
├── log.md         # "## [YYYY-MM-DD] op | title" + bullets, newest on top
├── _templates/    # source, wiki, decision-record (ADR), gap-doc, output
├── raw/           # immutable record (sources, meetings, snapshots, plans, review runs)
├── wiki/          # compiled knowledge: overview.md, architecture/, decisions/, gaps/, topics
└── output/        # deliverables for other people
```

Every folder that holds notes has an `_index.md` (`_templates/` and `evidence/` artifact
folders excepted). In sync mode `~/vault` also holds the global knowledge layer
(`wiki/hot.md`, `wiki/index.md`, `wiki/log.md` — claude-obsidian) and `projects/_index.md`.
`~/vault` is a git repo on one machine only (Obsidian Sync never syncs `.git`; no
obsidian-git on several devices).

## Which vault belongs to a directory

`vault-doctor --path <dir>` prints it. Order: nearest `.claude/vault.json` marker → git
project root (linked worktrees map to the main repo) → nearest folder in `~/projects` with
`CLAUDE.md`/`vault/`. Central folder names are kebab-case (`MyProject` → `my-project`).

**Local exceptions** (data that must never be synced — client NDA, employer, personal
finance): `<project>/.claude/vault.json` →
`{"path": "vault", "reason": "client-confidential"}` (optional `"project"` to share one vault
across sub-repos of one workspace). A marker with only a `reason` is local as well; a marker
`path` may not leave the project folder or point into the synced root.

## Tools (installed in `~/.local/bin`)

```
vault-scaffold <repo> [--project NAME] [--vault PATH]   # create missing layout; never overwrites
vault-doctor [DIR...]        # findings for the project; exit 1 on ERROR
vault-doctor --all           # one row per project (shown at session start in ~/projects)
vault-doctor --fix [DIR]     # create missing required files + folder _index.md files
vault-doctor --path [DIR]    # resolution as JSON
```

## Enforcement

- `session-load` (SessionStart): hot.md + the project's `_index.md` + doctor findings, or the
  workspace overview in `~/projects`; capped at 9 000 bytes (hook limit 10 000 chars).
- `vault-commit-guard` (PreToolUse Bash): `git commit` is blocked when the project has a vault
  and its `log.md` was not updated (staged for an in-repo vault, modified since the last
  commit for a central one). Escape: `NO-VAULT` in the commit message.

## Rules (full text in each vault's `CLAUDE.md`)

- **raw is immutable:** add `## Update YYYY-MM-DD`; a replaced note gets `status: superseded`.
- **Index rule:** a note write = folder `_index.md` line + master Recent + `log.md` entry.
- **Front matter:** `type, title, created, updated, status, tags, source`.
- **Naming:** English lowercase kebab-case ASCII; ADRs `ADR-NNN-short.md`; dated raw notes
  `YYYY-MM-DD-short.md`.
- **Data:** no secrets; confidential data only in a local-exception vault.
- **Routing:** project decisions → project vault; cross-project insight → `~/vault/wiki` (`/save`);
  task status → `TODO.md`.
