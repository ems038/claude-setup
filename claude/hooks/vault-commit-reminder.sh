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
  scope="Update the repo vault ($cwd/vault/) and its index, plus the navigation index in this repo's CLAUDE.md."
else
  scope="This repo has no vault/ yet. If the change is repo-specific, create $cwd/vault/ with an index; if it is cross-project knowledge, update ~/vault via /save and refresh ~/vault/wiki/index.md."
fi

msg="A git commit just landed. Per the commit=vault-update rule: ${scope} Then follow the Definition of Done — run the code-simplifier agent on the commit, then a superpowers review; the task/plan is DONE only after that review completes successfully."

printf '%s' "$msg" | jq -Rs '{hookSpecificOutput:{hookEventName:"PostToolUse",additionalContext:.}}'
exit 0
