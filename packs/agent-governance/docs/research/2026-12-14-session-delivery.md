# Session delivery spike (2026-12-13, Claude Code 2.1.332)

Scratch repo `~/projects/.spike-deliv` (deleted afterwards). Role `mechanic`, bypass mode.

## Findings

| Question | Observed |
|---|---|
| (a) `claude --bg --resume <uuid> "<msg>"` | While the session process is alive (state `done`, pid set) it **starts a copy** with a new id ("already running in the background"). Passing any flags (e.g. `--settings`) also starts a copy ("keeps its own saved options"). After `claude stop <id>` **and** waiting until `claude agents --json` shows `pid: null`, `claude --bg --resume <uuid> "<msg>"` **without flags** continues the same id, same worktree, same history (a.txt: one → two → three). |
| (b) SendMessage between sessions | Not needed; not tested. |
| (c) Hook payloads in a background session | SessionStart/UserPromptSubmit: `session_id` (full UUID), `cwd` = worktree path (`<root>/.claude/worktrees/<name>`), `agent_type` = role. Env: `CLAUDE_CODE_AGENT=<role>`, `CLAUDE_CODE_SESSION_ATTENDED=0`, `CLAUDE_CODE_SESSION_ID`, `CLAUDE_PROJECT_DIR` = worktree. **UserPromptSubmit also fires for the spawn brief and for every resume message.** Notification did not fire (nothing needed input); its fields are unverified. |
| (d) Remote Control | User setting `remoteControlAtStartup` starts RC in every background session. Saved options are fixed at spawn, so the launcher must pass `--settings '{"remoteControlAtStartup": false}'` at spawn time (effect to confirm in the Task 13 smoke). |
| (e) Governor mod in background sessions | Inconclusive (`echo claude agents probe` ran; the mod's guards target subagents). Irrelevant: agent guards are settings hooks (Task 4). |

## Decisions for the plan

- **`agent-send` delivery:** `claude stop <id>` → poll `claude agents --json` until the session's `pid` is null (timeout 30 s) → `claude --bg --resume <uuid> "[manager round N] <message>"` with no flags.
- **Prompt tags:** spawn briefs start with `[agent-brief]`, re-briefs with `[manager round N]`; `agent-intervention.sh` counts only prompts without these tags as owner interventions.
- **Spawn flags:** add `--settings '{"remoteControlAtStartup": false}'`.
- **Attention hook:** read `.notification_type // .type`, `.session_id`, `.cwd`; treat unknown shapes as "needs attention".
