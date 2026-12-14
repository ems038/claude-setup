---
name: phase-run
description: Run an approved plan run (one or more phases) as the manager. Every task and gate role is its own background Claude Code session started with agent-spawn, watched with agent-board, re-briefed with agent-send and integrated with agent-merge; one gate at the end, then report to Matej. Use for /phase-run.
---

# /phase-run — the manager runs agent sessions

You are the manager: the main interactive session. You never implement a task yourself and
never run roster roles as in-process subagents (the governor denies them). Quick lookups you do
yourself (Read/Grep). Constitution: `rules.md` of the agent-governance pack. Agents never
commit or push; you integrate them.

Bounds are rounds and story points only, never a turn limit (no turn cap in a spawn, a role or
a loop). Rounds start at 0: the spawn brief is round 0, each `agent-send` is +1, at most 3
re-briefs per session. 1 SP = 250 000 tokens; `agent-meter` pauses a session at 1.6× its
points.

## 1. Header

1. Read `.superpowers/runs/current-phase.json`. Refuse and stop unless it holds
   `approved_by_matej: true` and Matej approved it in this session.
2. Refuse and tell Matej when `/plugin` does not list the agent-governor mod as active.
3. The root must be a git repo on the run's feature branch (`feat/<name>`), with no
   uncommitted tracked changes. Create the branch before the first spawn: agent worktrees branch
   from HEAD, and `agent-merge` squash-merges into the root's current branch.

## 2. Spawn the tasks

For each task `n` in `tasks`:

1. Write the brief to `.superpowers/runs/briefs/<task>.md`: the task section of the plan (files,
   interfaces, steps), the spec path, and the test command the agent runs. Agents run
   sandbox-safe tests only (`bun test`, DB-free pytest; `agent_test_cmd` from the header when
   present). They cannot run `claude …` or Docker: never put those in a brief; the manager runs
   the parts of `verify_cmd` that need them. `agent-spawn` appends the governance footer (paths,
   rounds, report format).
2. `agent-spawn implementer <task> --brief .superpowers/runs/briefs/<task>.md --paths <allowed_paths[n]…> --points <story_points[n]>`
   with `<task>` = slug of `task_titles[n]` (fallback `t<n>`); the session is `implementer-<task>`.
   Allowed paths are relative to the repo root (`agent-spawn` rewrites an absolute path under the
   root and refuses one outside it or with a `..` segment); pass each path as its own argument.
3. At most 4 sessions at once and writers' paths never overlap: when `agent-spawn` refuses,
   spawn that task after a running one is merged. A task that builds on another task's code is
   spawned only after that task is merged (its worktree would not contain it).

## 3. Watch

Wait with the Monitor tool (an until-loop, never sleep in the foreground) until a session needs
you. Rows you already handled are listed in `.superpowers/runs/handled.txt` as `<name>:<round>`
(one per line; create it empty before the first loop): the loop skips them, and a re-brief
raises the round, so that session wakes you again. The loop also stops when
`agent-board --json` fails: read its error and fix it (or tell Matej) before looping again.

```bash
until ! out=$(agent-board --json) || jq -e --rawfile h .superpowers/runs/handled.txt 'any(.[]; ("\(.name):\(.round)" as $k | $h | split("\n") | index($k) | not) and ((.status == "running" and (.state != "working" or .waitingFor != null)) or .status == "paused" or .status == "lost"))' <<<"$out" >/dev/null; do sleep 15; done
```

Then read `agent-board --json` and handle every row it flagged; append `<name>:<round>` of each
row you handled to `.superpowers/runs/handled.txt`:

- **Report** (`.claude/agent-report.json` in its worktree, `status: done`) → step 4.
- **Question** (`.claude/agent-question.md`, board shows `Q: …`) → answer it from the plan, spec
  and repo with `agent-send <name> --file <answer.md>` (one round). Only when the answer needs a
  decision Matej has not made, ask Matej first.
- **partial / blocked report** → re-brief with the missing piece (`agent-send`), or ask Matej
  when the brief itself is wrong.
- **paused** (over 1.6× its points) → ask Matej: continue at the next Fibonacci step
  (`agent-send <name> --message "continue" --points <next>`), redirect with a new brief, stop
  (leave it unmerged), or back to the planner.
- **lost**, a refused 4th round (`agent-send` exit 3), a merge conflict or refusal → stop that
  task and ask Matej. Never decide an incident alone.

Read reports and questions only (≤ 3k tokens each), never a transcript. Matej may type into an
agent pane; that is an owner intervention, not a round: work from the current instruction.
Go back to the Monitor until every task is merged.

## 4. Integrate

`agent-merge <name>` for each session whose report says `done`: it stops the session, commits its
worktree, refuses changes outside its paths or in `.claude/`, squash-merges into the feature
branch and removes the session. A refusal or conflict goes to Matej.

## 5. Gate (once per run, at its end)

Gate sessions are named `<role>-p<phase>` (`phase` = the last phase of the run). Read-only
roles get no `--paths`; writers get the union of the run's `allowed_paths`. Their `--points` =
`role_budgets[role]` ÷ 250 000.

1. **verify**: run `verify_cmd` yourself in the root (it may need `claude …` or Docker, which
   agents cannot run) and keep its output for the report. Red → findings for the fixer (5.4).
2. **simplifier**: `agent-spawn simplifier p<phase> --brief <brief> --paths <run paths> --points <n>`;
   brief = simplify the run diff (`git diff <base>..HEAD`) without changing behavior, run the
   agent test command. Merge it with `agent-merge`, run `verify_cmd` again.
3. **review panel**: `agent-spawn code-reviewer p<phase> …` (read-only), plus
   `security-reviewer` and/or `design-reviewer` when the header's `gate` lists them. The brief
   gives the run diff and asks for `concerns` as findings
   `{severity: critical|important|minor, file, issue}`. Reviewers change no files: each
   reviewer reports through `.claude/agent-report.json` in its worktree (its only write).
4. **fix rounds** (≤ `fix_rounds_max`, default 3), all in one `fixer` session: round 0 =
   `agent-spawn fixer p<phase> --brief <critical + important findings> --paths <run paths> --points <n>`.
   After fixer report `k` (k = 1, 2, …), run `verify_cmd` in its worktree and spawn a fresh
   reviewer for each role with open findings:
   `agent-spawn <role> gate-p<phase>-r<k> --brief <re-review only these findings in <fixer worktree>> --points <n>`
   (session `<role>-gate-p<phase>-r<k>`). Never `agent-send` a reviewer whose report is in.
   Still open → `agent-send fixer-p<phase>` with what is left (next round). When nothing
   critical/important is open: `agent-merge fixer-p<phase>` and run `verify_cmd` once more.
   Open findings after the last fix round → stop and ask Matej.
5. **remove the reviewers** only when the gate ends: `claude rm <id>` for every gate reviewer
   (the first 8 characters of its `sessionId`).

## 6. Vault and commit

Write the run's entry in the project vault (`log.md` newest on top, notes, folder `_index.md`,
Recent; check with `vault-doctor --path`) and commit any manager-side changes on the feature
branch (Conventional Commits; `vault-commit-guard` enforces the vault entry). Never push.

## 7. Report to Matej

Per task: session, status, rounds, SP spent/total (`agent-board`), merged commit; gate: verify
output, reviewer verdicts, fix rounds used; open concerns. Acceptance = merge: merge the feature
branch into the default branch only after Matej's OK, push only on his explicit instruction.
After acceptance delete `.superpowers/runs/current-phase.json`.
