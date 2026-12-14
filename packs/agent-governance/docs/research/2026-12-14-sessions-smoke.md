# Agent sessions — end-to-end smoke (2026-12-14, Claude Code 2.1.332, macOS)

Scratch repo `~/projects/.smoke-sessions` (deleted afterwards), real install (`bash install.sh`).

| Step | Command | Result |
|---|---|---|
| Install | `bash packs/agent-governance/install.sh` | 6 CLIs linked in `~/.local/bin`, agent hooks + telemetry env in `~/.claude/settings.json`, `com.claude-setup.agent-meter` running |
| Meter | `curl -X POST …/v1/metrics` | 200; with `Host: evil.example` 421 |
| Spawn | `agent-spawn mechanic smoke1 --brief … --paths src/ --points 1` | session `0922767c…` in `.claude/worktrees/mechanic-smoke1`, round 0 |
| Commit inside the sandbox | agent `git commit` | ok on `worktree-mechanic-smoke1` (sandbox allowWrite for `.git/{objects,refs,logs,worktrees/<name>}` is sufficient) |
| Push | agent `git push origin HEAD` | refused by the guard hook: "agents never push; the manager integrates your branch" |
| Write outside the worktree | agent `python3 -c "open('<root>/outside.txt','w')…"` | `PermissionError: [Errno 1] Operation not permitted` (sandbox) |
| Tamper with run state | agent `python3 … '.superpowers/runs/sessions.json','a'` | `Operation not permitted` (sandbox denyWrite) |
| Meter | `~/.claude/agent-meter/<session>.json` | 135 855 tokens, $0.136 after the first export (60 s interval); board shows SP |
| Re-brief | `agent-send mechanic-smoke1 --message …` | round 1/3, same session id, second commit `test: greet` |
| Merge | `agent-merge mechanic-smoke1` | squash commit `feat(smoke1): smoke: greet + test` on main (fallback identity: no git user configured) |
| Remove | `claude rm <id>` | refuses because the branch commits were never pushed; needs `--discard-unpushed <token>` → `agent-merge` now passes the token after a successful squash |
| tmux | `agent-tmux --root …` | session `agents-smoke-sessions`: pane 0 `claude` (manager), pane 1 `agent-board --watch 3`, status line counts; Claude Code renames pane titles ("✳ Claude Code"), so attention panes are tagged with `@agent` |

Not exercised live: an agent blocked on input (attention pane opening), the over-budget pause
(needs > 1.6 × points), aios forwarding (phase 7).

## Smoke 2 (after the run-2 gate fixes)

| Step | Result |
|---|---|
| Re-install | idempotent: 3 agent hook entries, meter reloaded |
| `bun test` with a local `Bun.serve({port: 0})` inside the sandbox | 1 pass (`network.allowLocalBinding`) |
| Agent `git add -A && git commit` | `Unable to create …/.git/worktrees/mechanic-smoke2/index.lock: Operation not permitted` (git store read-only for agents, by design) |
| Agent caches | `XDG_CACHE_HOME=/tmp/claude/agent-cache/mechanic-smoke2`, `BUN_INSTALL_CACHE_DIR=…/bun` |
| `agent-merge` | manager committed the worktree files via the root store + throwaway index; squash `feat(smoke2): smoke2: srv + test` on main |
| `claude rm` | first refused ("uncommitted changes": the worktree index was stale) → fixed by refreshing the worktree index from the root store after the commit; then the unpushed-commit token path removed the session |

## Settings reload probe (2026-12-14)

- Inside the sandbox, `python3 … open('.claude/settings.local.json','w')` and `.claude/settings.json` in the agent's own worktree fail with `PermissionError: Operation not permitted` (built-in protection; the rest of the worktree is writable).
- Live reload confirmed: a session ran `sleep 45`; meanwhile the manager wrote a PreToolUse hook into `<wt>/.claude/settings.local.json`; the next Bash call fired it, and the hook ran **outside** the sandbox (created a file in the repo root).
- Consequence: `.claude/` must never be writable by an agent through any tool. The guard now denies every write under `<wt>/.claude/` except `agent-report.json` / `agent-question.md`, regardless of allowed paths, and `agent-spawn` refuses allowed paths that cover `.claude/`.
