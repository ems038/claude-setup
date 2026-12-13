#!/usr/bin/env bash
# PostToolUse(Bash): after a `git commit`, inject the commit=vault-update + Definition-of-Done reminder.
input=$(cat)
cmd=$(printf '%s' "$input" | jq -r '.tool_input.command // ""')
case "$cmd" in
  *"git commit"*) ;;
  *) exit 0 ;;
esac
cwd=$(printf '%s' "$input" | jq -r '.cwd // "."')

if [ -d "$cwd/vault" ]; then
  scope="Update the repo vault ($cwd/vault/): the note, its folder _index.md, the Recent list in vault/_index.md and a log.md entry on top, plus the navigation index in this repo's CLAUDE.md."
else
  scope="This repo has no vault/ yet. If the change is repo-specific, run \`vault-scaffold $cwd\` (or /new-project) to create the canonical vault, never by hand; if it is cross-project knowledge, update ~/vault via /save and refresh ~/vault/wiki/index.md."
fi

msg="A git commit just landed. Per the commit=vault-update rule: ${scope} Commits are one per run (a phase, or several phases when Matej says so); the run is DONE only after its gate (simplifier → review panel → verify, or Matej's own test method) passed and Matej accepted it."

printf '%s' "$msg" | jq -Rs '{hookSpecificOutput:{hookEventName:"PostToolUse",additionalContext:.}}'
exit 0
