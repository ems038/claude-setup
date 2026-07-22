#!/usr/bin/env bash
# SessionStart: load persistent memory into context — global vault hot, repo vault index, last snapshot.
input=$(cat)
cwd=$(printf '%s' "$input" | jq -r '.cwd // "."')
out=""

if [ -f "$HOME/vault/wiki/hot.md" ]; then
  out="${out}
### ~/vault/wiki/hot.md (read first)
$(head -c 4000 "$HOME/vault/wiki/hot.md")
"
fi
if [ -f "$cwd/vault/index.md" ]; then
  out="${out}
### repo vault index — $cwd/vault/index.md
$(head -c 4000 "$cwd/vault/index.md")
"
fi
if [ -f "$HOME/.claude/context-snapshots/latest.md" ]; then
  out="${out}
### last pre-compact snapshot
$(head -n 30 "$HOME/.claude/context-snapshots/latest.md")
"
fi

# Nothing to load -> stay silent.
[ -z "$(printf '%s' "$out" | tr -d '[:space:]')" ] && exit 0

printf '%s' "$out" | jq -Rs '{hookSpecificOutput:{hookEventName:"SessionStart",additionalContext:.}}'
exit 0
