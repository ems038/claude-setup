---
description: Set up a project with the canonical layout - project vault (sync or repo mode) via vault-scaffold, project CLAUDE.md, TODO.md, .gitignore. Never overwrites; merges and reports. Use for /new-project [path] [--project NAME].
argument-hint: "[repo-path] [--project NAME]"
---

# New project setup

## About

Give a project the identical baseline every project has: the project vault (v2)
(`~/projects/claude-setup/packs/context-management/repo-vault.md`), a project `CLAUDE.md`
from the template, a `TODO.md` and a `.gitignore`.
**Arguments:** `$ARGUMENTS` — repo path (default: current working directory) and an optional
`--project NAME` (default: repo folder name).

## Index

| Section | What it covers |
|---|---|
| Key rules | never overwrite, merge and report |
| Steps | 1 vault → 2 CLAUDE.md → 3 TODO.md → 4 .gitignore → 5 report |
| Output format | what the final report lists |

## Key rules (standing — apply for the whole task)

- Never overwrite an existing file. Existing file → merge the missing sections into it
  (keep every existing line, add only what is absent) and list it as `MERGED`; identical
  content → `OK`.
- The vault is created only by `vault-scaffold`, never by hand; do not migrate a legacy vault
  (`vault/index.md` etc.) — report it and let Matej decide.
- No commit. No secrets in any generated file.

## Steps

1. **Vault.** Run `vault-scaffold <repo> [--project NAME]` (installed at
   `~/.local/bin/vault-scaffold`; fallback `~/projects/claude-setup/scripts/vault-scaffold`).
   It creates the vault where the user's mode puts it (sync: `~/vault/projects/<project>/`,
   repo: `<repo>/vault/`; a `.claude/vault.json` marker overrides). `<vault>` below = the
   `vault` field of `vault-doctor --path <repo>`. Ask before scaffolding a project with
   confidential data in sync mode: it may need a local exception marker first.
   Keep its `CREATED` / `OK nothing to create` lines for the report. Exit 1 → stop and report
   the error. If a legacy layout exists (`vault/index.md`, `vault/architecture/` at the root),
   note it as a migration candidate.
2. **Project `CLAUDE.md`.** Template:
   `~/projects/claude-setup/packs/context-management/templates/project-CLAUDE.md`
   (sections Navigace, Postup práce (závazné), Závazné, Příkazy). Fill `{{project}}` and `{{vault}}` (`~`-relative path); fill
   the other `{{…}}` placeholders from what the repo shows (README, package files, Makefile),
   otherwise leave a short `TODO:` in place. If `CLAUDE.md` exists: add the missing sections
   and the missing Navigace lines (`<vault>/_index.md`, `TODO.md`); do not rewrite existing
   rules.
3. **`TODO.md`.** If missing, create:
   ```
   # TODO — <project>

   Stav úkolů projektu. Nové nahoru do "Otevřené"; hotové přesuň do "Hotovo" s datem.

   ## Otevřené
   - [ ] Vyplnit <vault>/wiki/overview.md (lidé, termíny, scope, systémy)

   ## Hotovo
   - [x] Projekt založen přes /new-project (YYYY-MM-DD)
   ```
   If it exists, leave it alone (`OK`).
4. **`.gitignore`.** Ensure these lines exist (append only the missing ones, under a
   `# new-project baseline` comment): `.env`, `.env.*`, `!.env.example`, `.DS_Store`,
   `__pycache__/`, `*.pyc`, `.venv/`, `venv/`, `node_modules/`, `dist/`, `build/`,
   `.pytest_cache/`, `.ruff_cache/`, `.metadata_cache/`, `graphify-out/`. Add stack-specific
   lines only when the repo shows that stack. Never ignore `vault/`.
5. **Vault log.** If step 1 created the vault, its `log.md` already has the scaffold entry.
   If step 2–4 changed anything, add a `## [YYYY-MM-DD] update | new-project baseline` entry on
   top of `<vault>/log.md` listing the files.

## Output format

```
/new-project <repo> — <project>
vault:      CREATED n paths | OK nothing to create   (+ legacy layout note if any)
CLAUDE.md:  CREATED | MERGED (sections added: …) | OK
TODO.md:    CREATED | OK
.gitignore: CREATED | MERGED (n lines) | OK
Next: fill <vault>/wiki/overview.md and the TODO: placeholders in CLAUDE.md.
```
