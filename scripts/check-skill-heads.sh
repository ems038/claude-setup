#!/usr/bin/env bash
# check-skill-heads.sh — head contract for skills, commands and agents.
# Contract (docs/skill-authoring.md): the first 100 lines carry an About,
# a self-describing Index and the key rules, so the head survives compaction
# (Claude Code re-attaches only the first 5,000 tokens of a skill).
#
#   SKILL.md          always: ## About, ## Index, ## Key rules in lines 1-100;
#                     frontmatter on line 1; description <= 1536 chars
#   command / agent   only when > 100 lines: ## About, ## Index and
#                     ## Key rules (agents: ## Role rules + ## Output contract)
#   any file          > 500 lines -> warning (Anthropic recommendation)
#
# Usage: scripts/check-skill-heads.sh [file...]
#        (no args = every skill, command and agent in this repo)
set -uo pipefail
HEAD_LINES=100
if [ $# -eq 0 ]; then
  cd "$(dirname "$0")/.."
  set --claude/skills/*/SKILL.md claude/commands/*.md packs/agent-governance/agents/*.md
fi

fail=0
has() { head -n "$HEAD_LINES" "$1" | grep -Eq "^$2( |\$)"; }
miss() { echo "FAIL $1: $2"; fail=1; }

for f in "$@"; do
  [ -f "$f" ] || { miss "$f" "not found"; continue; }
  lines=$(wc -l < "$f" | tr -d ' ')
  kind=command
  case "$f" in
    */SKILL.md) kind=skill ;;
    */agents/*) kind=agent ;;
  esac

  if [ "$kind" = skill ]; then
    [ "$(head -n 1 "$f")" = "---" ] || miss "$f" "frontmatter must start on line 1"
    desc=$(awk '/^---$/{n++; next} n==1 && /^(description|when_to_use):/' "$f" | wc -c | tr -d ' ')
    [ "$desc" -le 1536 ] || miss "$f" "description + when_to_use = $desc chars (> 1536)"
  fi

  if [ "$kind" = skill ] || [ "$lines" -gt "$HEAD_LINES" ]; then
    has "$f" "## About" || miss "$f" "no '## About' in lines 1-$HEAD_LINES"
    has "$f" "## Index" || miss "$f" "no '## Index' in lines 1-$HEAD_LINES"
    if [ "$kind" = agent ]; then
      has "$f" "## Role rules" || miss "$f" "no '## Role rules' in lines 1-$HEAD_LINES"
      has "$f" "## Output contract" || miss "$f" "no '## Output contract' in lines 1-$HEAD_LINES"
    else
      has "$f" "## Key rules" || miss "$f" "no '## Key rules' in lines 1-$HEAD_LINES"
    fi
  fi

  [ "$lines" -le 500 ] || echo "WARN $f: $lines lines (> 500, move detail to reference files)"
done

[ "$fail" -eq 0 ] && echo "OK: head contract holds for $# file(s)"
exit "$fail"
