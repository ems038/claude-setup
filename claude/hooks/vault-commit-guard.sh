#!/usr/bin/env bash
# PreToolUse(Bash): commit = vault update, enforced. A `git commit` is blocked (exit 2) when the
# project has a vault and its log.md was not updated: a vault inside the repo needs log.md
# staged or modified in the worktree (covers `git add -A && git commit` and `commit -a`); an
# external (central) vault needs log.md modified since the last commit.
# Escape hatch: NO-VAULT anywhere in the command. Projects without a vault are not blocked.
# It is a policy guard, not a security boundary: unparseable commands fail open.
input=$(cat)
cmd=$(printf '%s' "$input" | jq -r '.tool_input.command // ""')
# git (+ global options) commit, at the start of a command; not commit-graph, not grep "git commit"
commit_re='(^|[;&|(]|&&)[[:space:]]*git([[:space:]]+-[cC][[:space:]]+("[^"]*"|'"'"'[^'"'"']*'"'"'|[^[:space:]]+))*[[:space:]]+commit([[:space:]]|$)'
printf '%s' "$cmd" | grep -qE "$commit_re" || exit 0
case "$cmd" in *NO-VAULT*) exit 0 ;; esac

cwd=$(printf '%s' "$input" | jq -r '.cwd // "."')
dir=$(printf '%s' "$cmd" | grep -oE 'git([[:space:]]+-[cC][[:space:]]+("[^"]*"|'"'"'[^'"'"']*'"'"'|[^[:space:]]+))*[[:space:]]+commit' \
  | grep -oE -- '-C[[:space:]]+("[^"]*"|'"'"'[^'"'"']*'"'"'|[^[:space:]]+)' | tail -1 | sed -E 's/^-C[[:space:]]+//')
[ -z "$dir" ] && dir=$(printf '%s' "$cmd" | sed -nE 's/^[[:space:]]*cd[[:space:]]+("[^"]*"|'"'"'[^'"'"']*'"'"'|[^[:space:];&]+).*/\1/p')
dir=$(printf '%s' "$dir" | tr -d "\"'")
dir="${dir/#\~/$HOME}"
dir="${dir//\$HOME/$HOME}"
dir="${dir:-$cwd}"
case "$dir" in /*) ;; *) dir="$cwd/$dir" ;; esac

doctor=$(command -v vault-doctor || echo "$HOME/projects/claude-setup/scripts/vault-doctor")
vault=$(python3 "$doctor" --path "$dir" 2>/dev/null | jq -r '.vault // empty' 2>/dev/null)
[ -n "$vault" ] && [ -f "$vault/log.md" ] || exit 0
top=$(git -C "$dir" rev-parse --show-toplevel 2>/dev/null) || exit 0

case "$vault/" in
  "$top"/*)
    [ -n "$(git -C "$top" status --porcelain -- "${vault#"$top"/}/log.md")" ] && exit 0 ;;
  *)
    # shortcut: mtime-based; a Sync pull from another device can refresh it. Upgrade to a
    # content hash per commit if that ever lets stale commits through.
    last=$(git -C "$dir" log -1 --format=%ct 2>/dev/null || echo 0)
    logm=$(python3 -c 'import os,sys; print(int(os.path.getmtime(sys.argv[1])))' "$vault/log.md")
    [ "$logm" -ge "${last:-0}" ] && exit 0 ;;
esac

cat >&2 <<EOF
BLOCKED by vault-commit-guard: commit = vault update.
Add an entry on top of $vault/log.md ("## [$(date +%F)] <op> | <title>" + bullets), update the
note and its folder _index.md, stage log.md if the vault lives in this repo, then commit again.
Nothing worth recording? Put NO-VAULT in the commit message.
EOF
exit 2
