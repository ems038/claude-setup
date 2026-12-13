#!/usr/bin/env bash
# SessionStart: load memory — global hot.md, the project's vault index (vault v2 resolution) and
# vault-doctor findings; in the workspace root a one-row-per-project overview instead.
# Output is hard-capped at 9 000 bytes: above Claude Code's 10 000-char hook limit only a 2 KB
# preview reaches the model. Never inject transcripts (they leaked other sessions' data).
input=$(cat)
cwd=$(printf '%s' "$input" | jq -r '.cwd // "."')
doctor=$(command -v vault-doctor || echo "$HOME/projects/claude-setup/scripts/vault-doctor")
cfg="${CLAUDE_VAULT_CONFIG:-$HOME/.config/claude-vault/config.json}"
root=$(jq -r '.root // empty' "$cfg" 2>/dev/null)
root="${root:-$HOME/vault}"
root="${root/#\~/$HOME}"
out=""

if [ -f "$root/wiki/hot.md" ]; then
  out+="### $root/wiki/hot.md (read first)
$(head -c 2500 "$root/wiki/hot.md")
"
fi

res=$(python3 "$doctor" --path "$cwd" 2>/dev/null)
vault=$(printf '%s' "$res" | jq -r '.vault // empty' 2>/dev/null)
source=$(printf '%s' "$res" | jq -r '.source // empty' 2>/dev/null)
if [ -n "$vault" ]; then
  for idx in "$vault/_index.md" "$vault/index.md"; do
    [ -f "$idx" ] || continue
    out+="
### project vault index — $idx
$(head -c 3000 "$idx")
"
    break
  done
  out+="
### vault-doctor
$(python3 "$doctor" "$cwd" 2>/dev/null | head -c 1200)
"
elif [ "$source" = "workspace" ]; then
  out+="
### workspace overview (vault-doctor --all)
$(python3 "$doctor" --all 2>/dev/null | head -c 3500)
"
fi

[ -z "$(printf '%s' "$out" | tr -d '[:space:]')" ] && exit 0
printf '%s' "$out" | head -c 9000 | jq -Rs '{hookSpecificOutput:{hookEventName:"SessionStart",additionalContext:.}}'
exit 0
