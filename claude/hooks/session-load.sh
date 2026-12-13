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
# Canonical repo vault master index is vault/_index.md; vault/index.md is the legacy name.
for idx in "$cwd/vault/_index.md" "$cwd/vault/index.md"; do
  [ -f "$idx" ] || continue
  out="${out}
### repo vault index — $idx
$(head -c 4000 "$idx")
"
  break
done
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
