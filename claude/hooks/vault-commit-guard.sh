#!/usr/bin/env bash
# PreToolUse(Bash): commit = vault update, enforced. A `git commit` is blocked (exit 2) when the
# project has a vault and its log.md was not updated: a vault inside the repo needs log.md
# staged or modified in the worktree (covers `git add -A && git commit` and `commit -a`); an
# external (central) vault needs log.md modified since the last commit.
# Escape hatch: NO-VAULT anywhere in the command. Projects without a vault are not blocked.
# It is a policy guard, not a security boundary: unparseable commands fail open.
input=$(cat)
cmd=$(printf '%s' "$input" | jq -r '.tool_input.command // ""')
case "$cmd" in *commit*) ;; *) exit 0 ;; esac
case "$cmd" in *NO-VAULT*) exit 0 ;; esac
cwd=$(printf '%s' "$input" | jq -r '.cwd // "."')

# Shell-aware parse: drop heredoc bodies, tokenize with quotes respected, follow every `cd`,
# find `git [-C dir] [-c k=v] commit` at a command start. Prints the repo dir to check, or
# nothing (no commit, or a dir it cannot resolve such as `cd $VAR`: fail open).
read -r -d '' PARSER <<'PY'
import os, re, shlex
cmd, cur = os.environ["CMD"], os.environ["CWD"]
kept, end = [], None
for line in cmd.split("\n"):
    if end is not None:
        end = None if line.strip() == end else end
        continue
    m = re.search(r"<<-?\s*['\"]?(\w+)['\"]?", line)
    if m:
        end = m.group(1)
        line = line[:m.start()]
    kept.append(line)
try:
    lex = shlex.shlex("\n".join(kept), posix=True, punctuation_chars=";&|()\n")
    lex.whitespace_split = True
    lex.whitespace = " \t\r"  # newline separates commands (punctuation), not whitespace
    tokens = list(lex)
except ValueError:
    raise SystemExit(0)
def resolve(base, arg):
    if "$" in arg or "`" in arg:
        return None
    arg = os.path.expanduser(arg)
    return os.path.normpath(arg if os.path.isabs(arg) else os.path.join(base, arg))
start, i = True, 0
while i < len(tokens):
    t = tokens[i]
    if t and set(t) <= set(";&|()\n"):
        start, i = True, i + 1
        continue
    if start and t == "cd" and i + 1 < len(tokens):
        cur = resolve(cur, tokens[i + 1]) if cur else None
        i += 2
        start = False
        continue
    if start and t == "git":
        j, target = i + 1, cur
        while j + 1 < len(tokens) and tokens[j] in ("-C", "-c"):
            if tokens[j] == "-C":
                target = resolve(target, tokens[j + 1]) if target else None
            j += 2
        if j < len(tokens) and tokens[j] == "commit":
            if target:
                print(target)
            raise SystemExit(0)
    start = False
    i += 1
PY
dir=$(CMD="$cmd" CWD="$cwd" python3 -c "$PARSER")
[ -n "$dir" ] || exit 0
# Agent sessions (CLAUDE_CODE_AGENT) commit on their own worktree-* branch; the vault entry belongs
# to the manager's integration commit. The owner's own worktree sessions stay guarded.
if [ -n "$CLAUDE_CODE_AGENT" ]; then
  case "$(git -C "$dir" branch --show-current 2>/dev/null)" in worktree-*) exit 0 ;; esac
fi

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
