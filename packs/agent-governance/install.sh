#!/usr/bin/env bash
# Installs agent-governance roles and workflows. Copies (not symlinks): Claude Code
# refuses symlinked workflow files.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
if [[ "${1:-}" == "--team-hooks" ]]; then
  proj="$2"; settings="$proj/.claude/settings.json"; gate="$here/TEAM/hooks/task-gate.ts"
  mkdir -p "$proj/.claude"; [[ -f "$settings" ]] || echo '{}' > "$settings"
  bun -e "
    const f = '$settings'; const s = JSON.parse(await Bun.file(f).text()); s.hooks ??= {};
    const h = (m) => [{ hooks: [{ type: 'command', command: 'bun $gate ' + m }] }];
    s.hooks.TaskCreated = h('created'); s.hooks.TaskCompleted = h('completed'); s.hooks.TeammateIdle = h('idle');
    await Bun.write(f, JSON.stringify(s, null, 2));"
  echo "team hooks installed into $settings"
  exit 0
fi
target="$HOME/.claude"
if [[ "${1:-}" == "--target" ]]; then target="$2"; custom=1; else custom=0; fi

mkdir -p "$target/agents" "$target/workflows"
cp "$here"/agents/*.md "$target/agents/"
cp "$here"/workflows/*.js "$target/workflows/"
cp "$here/TEAM/lead.md" "$target/agents/team-lead.md"
echo "installed $(ls "$here"/agents/*.md | wc -l | tr -d ' ') agents and $(ls "$here"/workflows/*.js | wc -l | tr -d ' ') workflow(s) into $target"

if [[ $custom -eq 0 ]]; then
  alias_line="alias claude-team='CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1 claude --effort xhigh --teammate-mode tmux'"
  grep -qxF "$alias_line" "$HOME/.zshrc" 2>/dev/null || echo "$alias_line" >> "$HOME/.zshrc"
  echo "plugin: claude plugin marketplace add $(cd "$here/../.." && pwd) && claude plugin install agent-governor@claude-setup"
fi
