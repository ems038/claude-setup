#!/usr/bin/env bun
// agent-merge <name> [--into <branch>]
// Integrates a finished agent session: commits leftover work on the agent branch, squash-merges
// worktree-<name> into the root's current branch (or --into), commits with the summary from the
// agent's report, then `claude rm`. On conflict the root is restored and nothing is removed.
// Exit 0 merged, 1 refused/conflict, 2 usage.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runClaude, type RunClaude } from './agent-spawn.ts'
import { finish, projectRoot } from './lib/cli.ts'
import { OPEN, pathPrefix, readState, shortId, slug, updateSession } from './lib/state.ts'

export type MergeDeps = { runClaude: RunClaude }

// Fallback identity only for machines without git user.name/email: never override the user's.
const IDENT = { GIT_AUTHOR_NAME: 'agent-governance', GIT_AUTHOR_EMAIL: 'agents@localhost', GIT_COMMITTER_NAME: 'agent-governance', GIT_COMMITTER_EMAIL: 'agents@localhost' }

type Env = Record<string, string | undefined>
let gitEnv: Env = process.env

function git(cwd: string, ...args: string[]): { code: number; out: string } {
  const p = Bun.spawnSync(['git', '-C', cwd, ...args], { env: gitEnv })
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
  gitEnv = userName ? env : { ...IDENT, ...env }
  const original = git(root, 'branch', '--show-current').out
  const res = await mergeInner(argv, root, deps)
  if (res.code !== 0 && original && git(root, 'branch', '--show-current').out !== original) git(root, 'switch', '-q', original)
  return res
}

async function mergeInner(argv: string[], root: string, deps: MergeDeps): Promise<{ code: number; out: string }> {
  const [name, flag, into] = argv
  if (!name || (flag && (flag !== '--into' || !into))) return { code: 2, out: 'usage: agent-merge <name> [--into <branch>]' }
  const rec = readState(root).sessions[name]
  if (!rec || !OPEN.has(rec.status)) return { code: 1, out: `no mergeable session named ${name}` }
  if (git(root, 'status', '--porcelain', '--untracked-files=no').out) return { code: 1, out: 'refused: the root has uncommitted changes' }
  if (into && git(root, 'switch', '-q', into).code !== 0) return { code: 1, out: `cannot switch to ${into}` }
  if (rec.status === 'running') await deps.runClaude(['stop', shortId(rec.sessionId)], root) // never merge a live writer
  if (existsSync(rec.worktree)) {
    git(rec.worktree, 'add', '-A', '--', '.', ':!.claude')
    if (git(rec.worktree, 'diff', '--cached', '--quiet').code !== 0) git(rec.worktree, 'commit', '-q', '-m', `wip: ${name} uncommitted work`)
  }
  const branch = `worktree-${name}` // never from state: a crafted value could inject git options
  const changed = git(root, 'diff', '--name-only', `HEAD...${branch}`).out.split('\n').filter(Boolean)
  const touchesClaude = changed.filter((f) => f === '.claude' || f.startsWith('.claude/'))
  if (touchesClaude.length) return { code: 1, out: `refused: the branch touches .claude/ (hooks/settings would run in the manager): ${touchesClaude.join(', ')}` }
  const prefixes = rec.allowedPaths.map((p) => pathPrefix(p).replace(/\/$/, '')).filter(Boolean)
  const outside = changed.filter((f) => !prefixes.some((p) => f === p || f.startsWith(p + '/')))
  if (outside.length) return { code: 1, out: `refused: changes outside allowed paths: ${outside.join(', ')}` }
  const merged = git(root, 'merge', '--squash', branch)
  if (merged.code !== 0) {
    const files = git(root, 'diff', '--name-only', '--diff-filter=U').out.split('\n').filter(Boolean)
    git(root, 'reset', '-q', '--hard', 'HEAD')
    return { code: 1, out: `conflict merging ${branch}: ${files.join(', ') || merged.out}` }
  }
  git(root, 'reset', '-q', '--', '.claude')
  if (git(root, 'diff', '--cached', '--quiet').code === 0) {
    git(root, 'reset', '-q', '--hard', 'HEAD')
    return { code: 1, out: `nothing to merge from ${branch}` }
  }
  const commit = git(root, 'commit', '-q', '-m', subject(rec.task, rec.worktree, name))
  if (commit.code !== 0) {
    git(root, 'reset', '-q', '--hard', 'HEAD') // leave nothing half-staged
    return { code: 1, out: `commit failed: ${commit.out}` }
  }
  // The squash commit now holds every change, so the branch's own (never pushed) commits may go;
  // `claude rm` asks for that with a one-time token.
  const id = shortId(rec.sessionId)
  const rm = await deps.runClaude(['rm', id], root)
  const token = `${rm.stdout}\n${rm.stderr}`.match(/--discard-unpushed (\S+)/)?.[1]
  if (token) await deps.runClaude(['rm', id, '--discard-unpushed', token], root)
  updateSession(root, name, { status: 'merged' })
  return { code: 0, out: `${name} merged into ${git(root, 'branch', '--show-current').out}` }
}

if (import.meta.main) {
  finish(await mergeAgent(process.argv.slice(2), await projectRoot(), { runClaude }))
}
