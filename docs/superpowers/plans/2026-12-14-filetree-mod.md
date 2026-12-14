# Filetree Mod Implementation Plan

> **For agentic workers:** run as an agent session (`agent-spawn implementer filetree`). TDD; steps use checkbox (`- [ ]`) syntax.

**Goal:** A compact Claude Code mod that shows the whole project tree and colours every file by what Claude did to it this session (read, edited, created, committed) plus its git state; Enter on a file shows its diff. Plus a `mods/` catalog in claude-setup.

**Architecture:** Standalone plugin `mods/filetree/` in the claude-setup marketplace. Pure model in `src/` (tree, marks, rollup, filter, selection), thin hooks module (`tool.call` tracking, `/files` command, `Pane` render), UI from `Box`/`Text`/`Button`/`Input`/`Code` elements. Replaces the agent-governor Files pane (removed in phase 4 of the agent-sessions plan).

**Tech Stack:** TypeScript on the Claude Code mods runtime (2.1.332), `claude-code/testing` (bun shim for agent sessions), git CLI via `$.process.run`.

**Spec (short design, approved by Matej 2026-12-14, option A):** whole tree, not only changed files; colours for read / edited / created / committed and git status; Enter opens the diff; compact and good-looking; governor Files pane goes away. Matej: "buildni to když si na to věříš tak aby to bylo hezké a kompaktní".

## Global Constraints

- Plugin name `filetree`, version 0.1.0, command `/files` (the governor drops its `/files` in phase 4), pane id `filetree`.
- Colours (dark-theme hex, Text `color`): read `#b392f0`, edited `#ffab70`, created `#85e89d`, committed `#79b8ff`; git dirty marker `●` `#e3b341`; untracked `?` dim; deleted `−` `#f97583`.
- Precedence of the session mark: committed > created > edited > read. A folder shows the strongest mark of its descendants (one dot after the name).
- One line per row: `▸`/`▾` for folders, two-space indent per level, name, then right side `● M` style git letter; no icons beyond that.
- Draw only visible rows (cap 400 rows per render, "… N more" line); refresh git state on pane open and after write tools, never poll faster than every 3 s.
- `read` = Read / NotebookRead tool paths; `edited` = Edit / MultiEdit / NotebookEdit, and Write on an existing file; `created` = Write on a path that did not exist before the call (check before `next`); `committed` = path in `git log --since=<session start> --name-only`; Bash commands do not mark files but trigger a git refresh.
- Paths outside the repo root are ignored. Nothing is written to disk; state lives in memory.
- Diff view: tracked file → `git diff HEAD -- <path>` in `Code` with diff format; untracked / created → first 200 lines as plain code; a Back button and Escape-equivalent button return to the tree.
- git commands run with argv arrays only (`['git','-C',root,…]`), paths passed after `--`.
- Mod API facts: no generated types are available offline. Learn the API from working code: `packs/agent-governance/plugins/agent-governor/hooks/register.ts` and `src/ui/**`, the references in `~/.claude/plugins/marketplaces/claude-code-mods/plugins/mod-builder/skills/mod-builder/references/` (`ui-and-state.md`, `events.md`, `limits.md`, `testing.md`) and `.../data/api-map.json`, and `~/.local/share/claude-mods/cc-intelligent-ui/hooks/` for the `Code` element. Do not invent API: if a shape is not in those sources, ask the manager (`.claude/agent-question.md`).
- Tests: `bun test` in `mods/filetree` (copy `bunfig.toml` + `tests/bun-preload.ts` from the agent-governor plugin; host tests with `($, on)` are skipped under bun and run by the manager with `claude plugin test .`).

## Review Focus

1. A huge repo (node_modules ignored by git, 20k files) → listing uses `git ls-files -co --exclude-standard`, folders lazy, render capped; no freeze.
2. Write to a new file inside a new folder → `created`, folder rollup shows green, git `?`.
3. A path with spaces, unicode or a leading `-` → argv-safe, shown correctly.
4. Not a git repo → plain directory listing, no git column, no crash.
5. Pane opened in a narrow terminal (≤ 80 columns) → names truncate with `…`, right column stays aligned.

---

### Task F1: filetree mod + mods catalog

**Files:**
- Create: `mods/filetree/.claude-plugin/plugin.json`, `mods/filetree/hooks/hooks.json`, `mods/filetree/hooks/register.ts`, `mods/filetree/src/model.ts` (tree, marks, rollup, filter, rows), `mods/filetree/src/git.ts` (parsers for `ls-files`, `status --porcelain=v2 -z`, `log --name-only`), `mods/filetree/src/ui/{TreePane.ts,DiffView.ts,Row.ts,Legend.ts}`, `mods/filetree/tests/{model.test.ts,git.test.ts,ui.test.ts,register.test.ts}`, `mods/filetree/bunfig.toml`, `mods/filetree/tests/bun-preload.ts`, `mods/filetree/.gitignore` (`.claude-plugin/types/`, `node_modules/`), `mods/filetree/README.md`
- Create: `mods/README.md` (catalog: what a mod is, how to install from this marketplace, table of mods with purpose, source, pin, risk notes), `mods/mods.json` (machine-readable: name, source, ref, installed_by_default, purpose, risks) listing `filetree`, `agent-governor`, `cache-tax`, `cc-plugin-you-should-know` (built-in), `cc-plugin-easel` (built-in), `cc-intelligent-ui` (pinned `0731fc0b3d563e4ac28f7cba5d4421068f40b73b`, local clone `~/.local/share/claude-mods/cc-intelligent-ui`, never `site/install.sh`)
- Modify: `.claude-plugin/marketplace.json` (add `{"name": "filetree", "source": "./mods/filetree"}`)

**Interfaces:**
- Produces: `/files` command and `filetree` pane; `buildRows(state, opts): Row[]` with `Row = { path, name, depth, kind: 'dir'|'file', open?: boolean, mark?: 'read'|'edited'|'created'|'committed', git?: 'M'|'A'|'D'|'R'|'?'|'U' }`; `markTool(state, tool, path, existedBefore)`.

- [ ] **Step 1: Failing tests:** model (tree from ls-files fixture incl. nested folders; marks per tool incl. Write-new → created; precedence; folder rollup; filter by name; "changed only" keeps ancestors; row cap with "… N more"), git parsers (porcelain v2 with rename and spaces, `-z`), UI (row text compact, legend, narrow width truncation), host test (`tool.call` Read then Write new file → marks).
- [ ] **Step 2:** `bun test` → FAIL for the expected reasons.
- [ ] **Step 3:** Implement model, parsers, hooks, UI.
- [ ] **Step 4:** `bun test` → PASS (host tests skipped under bun).
- [ ] **Step 5:** Catalog files + marketplace entry; write `.claude/agent-report.json`.

**Acceptance (manager runs):** `cd mods/filetree && claude plugin test .` → 0 fail; `claude plugin validate mods/filetree` passes; `/files` opens the pane in a live session after `claude plugin install filetree@claude-setup`.

## Definition of Done

Gate at the end of run 3 (with phases 4 and 5): verify (`claude plugin test` both mods, `bun test ./tests` in the pack) → simplifier → code-reviewer → design-reviewer (compactness, colours, legibility) → ≤ 3 fix rounds → commit on `feat/run3-governor-filetree` + vault log → Matej accepts = merge.
