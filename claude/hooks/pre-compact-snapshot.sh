#!/usr/bin/env bash
# PreCompact: remind what must survive compaction. No transcript snapshot any more: it was
# re-injected into later sessions (raw JSONL of other projects, over the hook size limit).
printf '%s' "Before compacting, preserve: the active plan and its remaining Definition-of-Done step, unsaved decisions, and pending vault log/index updates." \
  | jq -Rs '{hookSpecificOutput:{hookEventName:"PreCompact",additionalContext:.}}'
exit 0
