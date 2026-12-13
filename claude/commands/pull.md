---
description: Selectively check out the given paths from origin/master into the current branch (never root config), summarize the changes and commit. Use for /pull <paths>.
argument-hint: <path> [path...]
---

# Selective Pull from origin/master

## About

Selectively pull specific directories from `origin/master` into the current
branch, summarize changes, and commit.
**Arguments:** `$ARGUMENTS` - Space-separated list of paths to pull (e.g., `src/`, `public/`, `src/components/`)

## Index

| Section | What it covers |
|---|---|
| Safety Rules | paths that are never pulled; how to report config changes on master |
| Execution Steps | 1 fetch → 2 validate paths → 3 config-change warning → 4 checkout → 5 summary → 6 commit → 7 final status |
| Example Usage | invocation examples |
| Output Format | expected CLI output |
| Edge Cases | no changes, checkout conflicts, invalid path, empty arguments |

## Key rules (standing — apply for the whole task)

- Never pull root config (`*.config.*`, `.env*`, `tsconfig.json`,
  `package*.json`), hidden dirs, build output, `.claude/`, Docker files, or any
  file in the repository root.
- Config changes on master → list them and warn; never pull them.
- Invalid path → warn and skip; empty arguments → usage help; no changes → no commit.

---

## Safety Rules (CRITICAL)

### NEVER Pull These Files/Directories:
- **Root config files**: `*.config.js`, `*.config.ts`, `*.config.mjs`, `.env*`, `tsconfig.json`, `package.json`, `package-lock.json`
- **Hidden directories**: `.github/`, `.vscode/`, `.husky/`
- **Build/output**: `node_modules/`, `.next/`, `dist/`, `build/`
- **Claude config**: `.claude/`
- **Docker files**: `Dockerfile`, `docker-compose*.yml`, `docker/`
- **Any file in repository root** unless explicitly in a subdirectory

### If Config Changes Detected:
If `git diff origin/master -- <config-files>` shows changes, **DO NOT pull them**. Instead:
1. List the changed config files
2. Show a brief diff summary
3. Warn the user: "⚠️ Config files have changes on master but were NOT pulled. Review manually if needed."

---

## Execution Steps

### Step 1: Fetch Latest
```bash
git fetch origin master
```

### Step 2: Validate Paths
For each path in `$ARGUMENTS`:
1. Check it's NOT a root config file
2. Check it's a valid directory or file path
3. If invalid, skip and warn

### Step 3: Check for Config Changes (Warning Only)
```bash
git diff --name-only origin/master -- "*.config.*" "tsconfig.json" "package.json" ".env*"
```
If any results, warn user but DO NOT pull these files.

### Step 4: Selective Checkout
For each validated path:
```bash
git checkout origin/master -- <path>
```

### Step 5: Show Changes Summary
```bash
git diff --cached --stat
```

Provide a human-readable summary:
- Number of files changed
- Key files/components updated
- Any notable changes (new files, deletions)

### Step 6: Commit Changes
Generate commit message based on paths:
- Single path: `Update <path> from origin/master`
- Multiple paths: `Update <path1>, <path2> from origin/master`
- If paths are `src/` and `public/`: `Update src and public from origin/master`

```bash
git commit -m "<generated message>"
```

### Step 7: Final Status
Show `git status` to confirm clean state.

---

## Example Usage

```
/pull src/
/pull src/ public/
/pull src/components/Profile/
/pull src/ui/components/
```

---

## Output Format

```
✅ Fetched latest from origin/master

📦 Pulling: src/, public/

⚠️ Config changes detected on master (NOT pulled):
   - package.json (2 changes)
   - tsconfig.json (1 change)
   Review these manually if needed.

📊 Changes Summary:
   16 files changed, 118 insertions(+), 47 deletions(-)
   - src/components/Profile/ (3 files)
   - src/ui/components/ (2 files)
   - public/assets/ (1 file)

✅ Committed: "Update src and public from origin/master"
```

---

## Edge Cases

1. **No changes**: If checkout results in no changes, inform user and skip commit
2. **Merge conflicts**: If checkout fails, show error and suggest manual resolution
3. **Invalid path**: Warn and skip, continue with valid paths
4. **Empty arguments**: Show usage help and available common paths
