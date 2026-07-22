#!/usr/bin/env bash
# PreCompact: snapshot recent transcript + remind to preserve in-flight plan/decisions before compaction.
input=$(cat)
tp=$(printf '%s' "$input" | jq -r '.transcript_path // ""')
sid=$(printf '%s' "$input" | jq -r '.session_id // "sess"')
cwd=$(printf '%s' "$input" | jq -r '.cwd // ""')
dir="$HOME/.claude/context-snapshots"
mkdir -p "$dir"
ts=$(date +%Y%m%d-%H%M%S)
out="$dir/${ts}-${sid}.md"
{
  echo "# Context snapshot $ts (pre-compact)"
  echo "session: $sid"
  echo "cwd: $cwd"
  echo
  if [ -f "$tp" ]; then
    echo "## last transcript tail"
    tail -n 60 "$tp" 2>/dev/null
  fi
} > "$out" 2>/dev/null
ln -sf "$out" "$dir/latest.md" 2>/dev/null

printf '%s' "Saved pre-compact snapshot to $out. When compacting, preserve: the active plan and its remaining Definition-of-Done step (code-simplifier -> superpowers review -> done), any unsaved decisions, and pending vault/index updates." \
  | jq -Rs '{hookSpecificOutput:{hookEventName:"PreCompact",additionalContext:.}}'
exit 0
