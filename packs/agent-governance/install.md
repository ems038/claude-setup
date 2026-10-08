# Agent governance — install

1. `claude --version` ≥ 2.1.287 (`brew upgrade --cask claude-code`).
2. `bash packs/agent-governance/install.sh` — roles → `~/.claude/agents/`, workflows →
   `~/.claude/workflows/`, alias `claude-team` in `~/.zshrc`.
3. Mod: `claude plugin marketplace add ~/projects/claude-setup` then
   `claude plugin install agent-governor@claude-setup`; in a session `/plugin` must show
   `agent-governor` among active mods.
4. Dashboard: `claude plugin marketplace add simple10/agents-observe` then
   `claude plugin install agents-observe` (needs Docker).
5. Video skills (motion-designer): `bunx skills add remotion-dev/skills` and
   `bunx skills add heygen-com/hyperframes`; ffmpeg via `brew install ffmpeg`.
6. Re-run step 2 after every change in `agents/` or `workflows/`.
7. cache-tax (cold-send guard): `claude plugin marketplace add karanb192/claude-code-mods`,
   `claude plugin install cache-tax@claude-code-mods`. Keep-warm only on demand
   (`/keepwarm 90m` before a break), never `/keepwarm always`.
8. you-should-know (built-in heads-up side agent): `/plugin enable cc-plugin-you-should-know@builtin`.
   It costs tokens; check its share in `/usage` after a week.
9. Panes: `/agents-board` (agents, story points), `/files` (files); the task band shows
   by itself when the main session keeps a task list. TEAM hooks for a project:
   `bash install.sh --team-hooks <project>`.
