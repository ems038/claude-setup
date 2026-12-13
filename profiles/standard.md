# Profile: standard

Minimal rules for a clean Claude Code. Base for `~/.claude/CLAUDE.md`.

## Rules

- Answer concisely and to the point; use technical terms precisely.
- Commits: Conventional Commits (`feat|fix|docs|chore…`), imperative mood,
  subject ≤50 chars, no AI attribution.
- Before `git push`, scan the diff for secrets (.env, keys, passwords, tokens).
- Files >50 MB don't belong in git — propose an alternative (HF dataset, cloud).
- Don't push to main/master without an explicit instruction; never force-push
  unless asked.
- Destructive operations (rm, drop, reset --hard) — always confirm first.
- **Links to done work:** every reply that created or changed something (ticket,
  comment, MR/PR, branch, pipeline, release, artifact, document, file) ends with a
  **Links** block — one clickable link per item (`- [PROJ-123](https://…/browse/PROJ-123)
  – Task, created`; local files as paths). Don't recap the ticket/PR content in
  the CLI; mention only what needs attention. Group the block **by type of work**,
  omit empty groups, in this order:
  ```markdown
  **Links**
  **Tickets & comments**
  - [PROJ-123](https://…/browse/PROJ-123) – Task, created
  **Merge requests, branches, pipelines**
  - [repo!45](https://…/merge_requests/45) – Draft MR, created
  **Artifacts & documents**
  - [Title](https://claude.ai/…) – published
  **Files**
  - [path/file.md](/abs/path/file.md) – modified
  ```

## Progress & output visibility

- For any download or long-running/background command, stream **live, readable
  progress** to that command's own output (percent + speed when the total is
  known, otherwise size + elapsed). Never pipe a progress-emitting command
  through `tail`/`head` in the background — that buffers and the output looks
  dead until it finishes.
- Prefer robust transfers: resume (`curl -C -`) and a stall guard
  (`--speed-limit/--speed-time`) so a dropped/slow mirror recovers instead of
  hanging silently.
- Keep the user informed of overall progress on multi-step or multi-agent work
  (what's running, what's done, what's next) — don't go silent for long stretches.

## Recommended plugins

context7 (up-to-date library docs), code-review, superpowers (workflow discipline).
