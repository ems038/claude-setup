# filetree

A compact `/files` pane: the whole project tree, each file coloured by what Claude did to it this session,
with its git state on the right. Enter on a file shows its diff.

```
⎇ main                        2 read · 1 edited · 1 created · 3 changed
● read ● edited ● created ● committed  M changed  ? untracked
[Find a file]  Changed only  Collapse
▾ src ●
  ▸ ui ●
    git.ts
    model.ts                                                               M
  README.md                                                                M
```

## Marks

| Mark | Colour | When |
|---|---|---|
| read | `#b392f0` | Read, NotebookRead |
| edited | `#ffab70` | Edit, MultiEdit, NotebookEdit, Write to an existing file |
| created | `#85e89d` | Write to a path that did not exist before the call |
| committed | `#79b8ff` | in `git log --since=<session start> --name-only` |

The strongest wins (committed > created > edited > read). A folder shows the strongest mark below it as one
dot after its name; `●` is only ever Claude's. Git column, letters only: `M/A/R/U` changed (`#e3b341`), `?`
untracked (dim), `D` deleted (`#f97583`). On a narrow pane the header drops `changed` first, then the smallest
counts, and keeps 12 columns for the branch.

## Use

- `/files` opens the pane (works mid-turn). Enter on a folder opens it; on a file, shows its diff against
  `HEAD`, or the first 200 lines of a new or untracked file. `‹ Back to files` (key `b`) returns to the tree, with
  the focus on the row you opened. Secret-looking files (`.env*`, `*.pem`, `*.key`, `id_*`, `*credentials*`,
  `*.p12`) and files whose real path leaves the project (symlinks) are never previewed.
- A failed git or folder listing shows one line `! <command> failed: <why>` above the rows.
- Type in *Find a file* to filter by name; *Changed only* keeps marked or git-changed files; *Collapse*
  closes every folder.

## Limits

- Listing is `git ls-files -co --exclude-standard`, so ignored files (node_modules) never load. Folders
  draw only when open, at most 400 rows per render (`… N more`).
- git refreshes when the pane opens and after write tools or Bash, never more often than every 3 s, and
  not at all while the pane is closed or not placed.
- Every git call runs as `git --literal-pathspecs --no-optional-locks -c core.fsmonitor=false -C <root>`,
  paths after `--`; diffs add `--no-ext-diff --no-textconv`, so repo config cannot run a program.
- Colours are tuned for dark terminals.
- Outside a git repo: plain folder listing, no git column, no diff.
- Everything lives in memory for the session; nothing is written to disk.

## Test

```bash
bun test                 # agent sessions: model, parsers, UI; host tests skipped
claude plugin test .     # everything, including the host tests
claude plugin validate .
```
