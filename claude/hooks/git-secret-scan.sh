#!/usr/bin/env bash
# PreToolUse(Bash): block `git push` if the outgoing diff contains likely secrets.
# Deterministic enforcement of the "scan diff for secrets before push" rule.
input=$(cat)
# Agent sessions are guarded by agent-guard + the sandbox; running git here would execute
# config the agent may have planted in its worktree, outside the sandbox.
[ -n "$CLAUDE_CODE_AGENT" ] && exit 0
cmd=$(printf '%s' "$input" | jq -r '.tool_input.command // ""')
case "$cmd" in
  *"git push"*) ;;
  *) exit 0 ;;
esac
cd "$(printf '%s' "$input" | jq -r '.cwd // "."')" 2>/dev/null || exit 0

# What will actually be pushed: commits ahead of upstream (+ anything staged), fallback to last commit.
range=""
up=$(git rev-parse --abbrev-ref --symbolic-full-name '@{u}' 2>/dev/null)
[ -n "$up" ] && range="$up..HEAD"
diff=$( { [ -n "$range" ] && git diff "$range"; git diff --cached; git diff HEAD~1 2>/dev/null; } 2>/dev/null )
[ -z "$diff" ] && exit 0

# High-confidence patterns only (keep false positives low).
hits=$(printf '%s' "$diff" | grep -nEi \
  -e 'BEGIN( RSA| EC| OPENSSH| PGP| DSA)? PRIVATE KEY' \
  -e 'AKIA[0-9A-Z]{16}' \
  -e '(secret|password|passwd|token|api[_-]?key|access[_-]?key)["'"'"' ]*[:=]["'"'"' ]*[A-Za-z0-9/+_=-]{16,}' \
  -e 'sk-[A-Za-z0-9]{20,}' \
  -e 'ghp_[A-Za-z0-9]{20,}' \
  -e 'xox[baprs]-[A-Za-z0-9-]{10,}' \
  -e 'hf_[A-Za-z0-9]{20,}' \
  2>/dev/null | head -6)

if [ -n "$hits" ]; then
  {
    echo "🚫 git push BLOCKED — possible secret(s) in the outgoing diff:"
    echo "$hits"
    echo "Remove/rotate the value(s) and move them to .env, or push manually from the terminal if this is a false positive."
  } >&2
  exit 2   # exit 2 = block the tool; stderr is fed back to Claude
fi
exit 0
