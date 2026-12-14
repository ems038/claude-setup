#!/usr/bin/env bun
// agent-merge <name> [--into <branch>]
// Integrates a finished agent session. Agents cannot write the repo's git store (sandbox), so the
// manager commits their worktree here, with git hardened against anything the agent could plant:
// the root's own git store + a throwaway index (the worktree's gitfile, commondir and config are
// never read), fsmonitor and hooks off, no external diff. Then: checks on the branch SHA (no .claude/,
// no hook configuration, only allowed paths), squash-merge of that SHA into the root's current
// branch (or --into), `claude rm`. Exit 0 merged, 1 refused/conflict, 2 usage.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runClaude, type RunClaude } from './agent-spawn.ts'
import { finish, projectRoot } from './lib/cli.ts'
import { waitStopped } from './lib/sessions.ts'
import { OPEN, pathPrefix, readState, shortId, slug, updateSession } from './lib/state.ts'

export type MergeDeps = { runClaude: RunClaude; sleep?: (ms: number) => Promise<void>; timeoutMs?: number; pollMs?: number }
type Env = Record<string, string | undefined>

// Fallback identity only for machines without git user.name: never override the user's.
const IDENT = { GIT_AUTHOR_NAME: 'agent-governance', GIT_AUTHOR_EMAIL: 'agents@localhost', GIT_COMMITTER_NAME: 'agent-governance', GIT_COMMITTER_EMAIL: 'agents@localhost' }
const SAFE = ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-c', 'diff.external=', '-c', 'core.sshCommand=false']
const HOOK_CONFIG = /^(\.husky|\.githooks|\.git-hooks)(\/|$)|^(\.pre-commit-config\.ya?ml|lefthook(-local)?\.ya?ml|\.lefthookrc|\.gitattributes|\.gitmodules)$/

function run(env: Env, cwd: string, args: string[]): { code: number; out: string } {
  const p = Bun.spawnSync(['git', ...SAFE, ...args], { cwd, env })
  return { code: p.exitCode ?? 1, out: (p.stdout.toString() + p.stderr.toString()).trim() }
}

function subject(task: string, worktree: string, name: string): string {
  const file = join(worktree, '.claude/agent-report.json')
  let summary = `integrate ${name}`
  try { if (existsSync(file)) summary = String(JSON.parse(readFileSync(file, 'utf8')).summary || summary) } catch { /* keep default */ }
  const head = `feat(${slug(task)}): `
  return head + summary.split('\n')[0].trim().slice(0, Math.max(10, 50 - head.length))
}

export async function mergeAgent(argv: string[], root: string, deps: MergeDeps, env: Env = process.env): Promise<{ code: number; out: string }> {
  const userName = Bun.spawnSync(['git', '-C', root, 'config', 'user.name'], { env }).stdout.toString().trim()
  const base: Env = userName ? env : { ...IDENT, ...env }
  const inRoot = (...a: string[]) => run(base, root, a)
  const original = inRoot('branch', '--show-current').out
  const res = await mergeInner(argv, root, deps, base, inRoot)
  if (res.code !== 0 && original && inRoot('branch', '--show-current').out !== original) inRoot('switch', '-q', original)
  return res
}

async function mergeInner(argv: string[], root: string, deps: MergeDeps, base: Env, inRoot: (...a: string[]) => { code: number; out: string }) {
  const [name, flag, into] = argv
  if (!name || (flag && (flag !== '--into' || !into))) return { code: 2, out: 'usage: agent-merge <name> [--into <branch>]' }
  const rec = readState(root).sessions[name]
  if (!rec || !OPEN.has(rec.status)) return { code: 1, out: `no mergeable session named ${name}` }
  if (inRoot('status', '--porcelain', '--untracked-files=no').out) return { code: 1, out: 'refused: the root has uncommitted changes' }
  // never touch the worktree of a live writer: stop and wait, whatever its recorded status
  const id = shortId(rec.sessionId)
  await deps.runClaude(['stop', id], root)
  const wait = { sleep: deps.sleep ?? Bun.sleep, timeoutMs: deps.timeoutMs ?? 30_000, pollMs: deps.pollMs ?? 1_000 }
  if (!(await waitStopped(deps.runClaude, root, id, rec.sessionId, wait))) return { code: 1, out: `${name} did not stop; nothing merged` }
  if (into && inRoot('switch', '-q', into).code !== 0) return { code: 1, out: `cannot switch to ${into}` }

  const branch = `worktree-${name}` // never from state: a crafted value could inject git options
  const common = join(root, '.git')
  const parent = inRoot('rev-parse', '--verify', `refs/heads/${branch}^{commit}`).out
  if (!/^[0-9a-f]{40}$/.test(parent)) return { code: 1, out: `no branch ${branch}` }
  let sha = parent
  if (existsSync(rec.worktree)) {
    // Commit the agent's files with the ROOT's git store and a throwaway index: the worktree is read
    // as plain files, its own git metadata (gitfile, commondir, config.worktree, HEAD) is never used.
    const scratch = mkdtempSync(join(tmpdir(), 'agent-merge-'))
    try {
      const plumb = (...a: string[]) => run({ ...base, GIT_INDEX_FILE: join(scratch, 'index') }, rec.worktree, ['--git-dir', common, '--work-tree', rec.worktree, ...a])
      if (plumb('read-tree', parent).code !== 0 || plumb('add', '-A', '--', '.', ':!.claude', ':!.git').code !== 0) return { code: 1, out: `cannot stage the work of ${name}` }
      const tree = plumb('write-tree').out
      if (tree !== inRoot('rev-parse', `${parent}^{tree}`).out) {
        const made = plumb('commit-tree', tree, '-p', parent, '-m', subject(rec.task, rec.worktree, name)).out
        if (!/^[0-9a-f]{40}$/.test(made) || inRoot('update-ref', `refs/heads/${branch}`, made, parent).code !== 0) return { code: 1, out: `cannot commit the work of ${name}` }
        sha = made
        // the worktree's own index still describes the old tip; refresh it from the root's store so
        // `claude rm` sees a clean worktree (agents cannot write .git, so this index is ours)
        run({ ...base, GIT_INDEX_FILE: join(common, 'worktrees', name, 'index') }, rec.worktree, ['--git-dir', common, '--work-tree', rec.worktree, 'read-tree', sha])
      }
    } finally {
      rmSync(scratch, { recursive: true, force: true })
    }
  }
  const changed = inRoot('diff', '--no-ext-diff', '--name-only', `HEAD...${sha}`).out.split('\n').filter(Boolean)
  const touchesClaude = changed.filter((f) => f === '.claude' || f.startsWith('.claude/'))
  if (touchesClaude.length) return { code: 1, out: `refused: the branch touches .claude/ (hooks/settings would run in the manager): ${touchesClaude.join(', ')}` }
  const hooks = changed.filter((f) => HOOK_CONFIG.test(f))
  if (hooks.length) return { code: 1, out: `refused: the branch changes git hook configuration: ${hooks.join(', ')}` }
  const prefixes = rec.allowedPaths.map((p) => pathPrefix(p).replace(/\/$/, '')).filter(Boolean)
  const outside = changed.filter((f) => !prefixes.some((p) => f === p || f.startsWith(p + '/')))
  if (outside.length) return { code: 1, out: `refused: changes outside allowed paths: ${outside.join(', ')}` }

  const merged = inRoot('merge', '--squash', sha)
  if (merged.code !== 0) {
    const files = inRoot('diff', '--name-only', '--diff-filter=U').out.split('\n').filter(Boolean)
    inRoot('reset', '-q', '--hard', 'HEAD')
    return { code: 1, out: `conflict merging ${branch}: ${files.join(', ') || merged.out}` }
  }
  if (inRoot('diff', '--cached', '--quiet', '--no-ext-diff').code === 0) {
    inRoot('reset', '-q', '--hard', 'HEAD')
    return { code: 1, out: `nothing to merge from ${branch}` }
  }
  const commit = inRoot('commit', '-q', '--no-verify', '-m', subject(rec.task, rec.worktree, name))
  if (commit.code !== 0) {
    inRoot('reset', '-q', '--hard', 'HEAD') // leave nothing half-staged
    return { code: 1, out: `commit failed: ${commit.out}` }
  }
  // The squash commit holds every change of `sha`; the branch's own commits may go, but only if
  // the branch has not moved and `claude rm` refused exactly because they were never pushed.
  const rm = await deps.runClaude(['rm', id], root)
  const said = `${rm.stdout}\n${rm.stderr}`
  const token = /unpushed commit/.test(said) ? said.match(/--discard-unpushed (\S+)/)?.[1] : undefined
  let removed = rm.code === 0 && !/^kept /m.test(said)
  if (!removed && token && inRoot('rev-parse', `refs/heads/${branch}`).out === sha) {
    const second = await deps.runClaude(['rm', id, '--discard-unpushed', token], root)
    removed = second.code === 0 && !/^kept /m.test(`${second.stdout}\n${second.stderr}`)
  }
  updateSession(root, name, { status: removed ? 'merged' : 'done' })
  const target = inRoot('branch', '--show-current').out
  return { code: 0, out: removed ? `${name} merged into ${target}` : `${name} merged into ${target}, but the session was not removed: ${said.trim().split('\n')[0]}` }
}

if (import.meta.main) {
  finish(await mergeAgent(process.argv.slice(2), await projectRoot(), { runClaude }))
}
