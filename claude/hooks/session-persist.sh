#!/usr/bin/env bash
# SessionEnd: persist a session marker to the global log + queue the session for pattern extraction.
input=$(cat)
sid=$(printf '%s' "$input" | jq -r '.session_id // "sess"')
reason=$(printf '%s' "$input" | jq -r '.reason // ""')
cwd=$(printf '%s' "$input" | jq -r '.cwd // ""')
ts=$(date +"%Y-%m-%d %H:%M")

# Prepend to global vault log (convention: newest on top).
log="$HOME/vault/wiki/log.md"
if [ -f "$log" ]; then
  tmp=$(mktemp) || exit 0
  { echo "- $ts — session ${sid} ended (${reason}) — cwd: ${cwd}"; echo; cat "$log"; } > "$tmp" 2>/dev/null && mv "$tmp" "$log"
fi

# Continuous-learning queue: review later, extract reusable patterns into skills/vault.
q="$HOME/.claude/learn-queue.md"
[ -f "$q" ] || echo "# Sessions to review — extract reusable patterns/skills" > "$q"
echo "- [ ] $ts session ${sid} (${cwd}) -> extract reusable patterns/skills into vault or a skill" >> "$q"
exit 0
