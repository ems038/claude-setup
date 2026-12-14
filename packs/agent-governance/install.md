# Agent governance — install

1. `claude --version` ≥ 2.1.332 (`brew upgrade --cask claude-code`), `tmux`, `bun`.
2. `bash packs/agent-governance/install.sh` — roles → `~/.claude/agents/`, workflows →
   `~/.claude/workflows/`, agent CLIs (`agent-spawn`, `agent-send`, `agent-merge`,
   `agent-board`, `agent-tmux`, `agent-meter`) → `~/.local/bin`, agent hooks + telemetry env
   → `~/.claude/settings.json`, `agent-meter` login service. With `AIOS_URL=…` the meter also
   forwards to aios (token in `~/.claude/agent-meter/aios-token`, 0600).
   Daily use: `agent-tmux` in the project, then work with the manager on the left.
3. Mod: `claude plugin marketplace add ~/projects/claude-setup` then
   `claude plugin install agent-governor@claude-setup`; in a session `/plugin` must show
   `agent-governor` among active mods.
4. Video skills (motion-designer): `bunx skills add remotion-dev/skills` and
   `bunx skills add heygen-com/hyperframes`; ffmpeg via `brew install ffmpeg`.
5. Re-run step 2 after every change in `agents/` or `workflows/`.
6. cache-tax (cold-send guard): `claude plugin marketplace add karanb192/claude-code-mods`,
   `claude plugin install cache-tax@claude-code-mods`. Keep-warm only on demand
   (`/keepwarm 90m` before a break), never `/keepwarm always`.
7. you-should-know (built-in heads-up side agent): `/plugin enable cc-plugin-you-should-know@builtin`.
   It costs tokens; check its share in `/usage` after a week.
8. Panes: `/agents-board` (agents, story points), `/files` (files); the task band shows
   by itself when the main session keeps a task list.
