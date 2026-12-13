#!/usr/bin/env bash
# Entry point for agent-session hooks: agent-hook.sh guard|intervention|attention.
# Free outside agent sessions: CLAUDE_CODE_AGENT is only set in sessions started with --agent.
[ -n "$CLAUDE_CODE_AGENT" ] || exit 0
here=$(cd "$(dirname "$(readlink -f "$0")")" && pwd)
exec bun "$here/agent-hooks.ts" "$1"
