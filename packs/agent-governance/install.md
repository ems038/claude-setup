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
