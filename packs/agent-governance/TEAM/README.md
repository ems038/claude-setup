# TEAM mode (agent teams)

Use for xhigh/max effort phases with parallel, independent work: review panels,
cross-layer modules. Not for sequential task chains (use `/phase-run`).

Start: `claude-team` (alias = `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1 claude --effort xhigh --teammate-mode tmux`; run inside tmux or iTerm2 for split panes).
First prompt: `Act as team-lead per ~/.claude/agents/team-lead.md for the current phase.`
Gate hooks (`TEAM/hooks/`) are installed by `install.sh` into the project's
`.claude/settings.json` only when you run `install.sh --team-hooks <project>`.
Agent teams are never enabled globally: with them on, named subagents become teammates.
