#!/usr/bin/env bun
// agent-merge <name> [--into <branch>]
// Integrates a finished agent session: commits leftover work on the agent branch, squash-merges
// worktree-<name> into the root's current branch (or --into), commits with the summary from the
// agent's report, then `claude rm`. On conflict the root is restored and nothing is removed.
// Exit 0 merged, 1 refused/conflict, 2 usage.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runClaude, type ClaudeResult } from './agent-spawn.ts'
import { readState, writeState } from './lib/state.ts'

export type MergeDeps = { runClaude: (args: string[], cwd: string) => Promise<ClaudeResult> }

const IDENT = { GIT_AUTHOR_NAME: 'agent-governance', GIT_AUTHOR_EMAIL: 'agents@localhost', GIT_COMMITTER_NAME: 'agent-governance', GIT_COMMITTER_EMAIL: 'agents@localhost' }

function git(cwd: string, ...args: string[]): { code: number; out: string } {
  const p = Bun.spawnSync(['git', '-C', cwd, ...args], { env: { ...IDENT, ...process.env } })
  return { code: p.exitCode ?? 1, out: (p.stdout.toString() + p.stderr.toString()).trim() }
}

function subject(task: string, worktree: string, name: string): string {
  const file = join(worktree, '.claude/agent-report.json')
  let summary = `integrate ${name}`
  try { if (existsSync(file)) summary = String(JSON.parse(readFileSync(file, 'utf8')).summary || summary) } catch { /* keep default */ }
  const head = `feat(${task.toLowerCase()}): `
  return head + summary.split('\n')[0].trim().slice(0, Math.max(10, 50 - head.length))
}

export async function mergeAgent(argv: string[], root: string, deps: MergeDeps): Promise<{ code: number; out: string }> {
  const [name, flag, into] = argv
  if (!name || (flag && (flag !== '--into' || !into))) return { code: 2, out: 'usage: agent-merge <name> [--into <branch>]' }
  const rec = readState(root).sessions[name]
  if (!rec || !['done', 'paused', 'running'].includes(rec.status)) return { code: 1, out: `no mergeable session named ${name}` }
  if (git(root, 'status', '--porcelain', '--untracked-files=no').out) return { code: 1, out: 'refused: the root has uncommitted changes' }
  if (into && git(root, 'switch', '-q', into).code !== 0) return { code: 1, out: `cannot switch to ${into}` }
  if (existsSync(rec.worktree)) {
    git(rec.worktree, 'add', '-A', '--', '.', ':!.claude')
    if (git(rec.worktree, 'diff', '--cached', '--quiet').code !== 0) git(rec.worktree, 'commit', '-q', '-m', `wip: ${name} uncommitted work`)
  }
  const merged = git(root, 'merge', '--squash', rec.branch)
  if (merged.code !== 0) {
    const files = git(root, 'diff', '--name-only', '--diff-filter=U').out.split('\n').filter(Boolean)
    git(root, 'reset', '-q', '--hard', 'HEAD')
    return { code: 1, out: `conflict merging ${rec.branch}: ${files.join(', ') || merged.out}` }
  }
  git(root, 'reset', '-q', '--', '.claude')
  if (git(root, 'diff', '--cached', '--quiet').code === 0) {
    git(root, 'reset', '-q', '--hard', 'HEAD')
    return { code: 1, out: `nothing to merge from ${rec.branch}` }
  }
  const commit = git(root, 'commit', '-q', '-m', subject(rec.task, rec.worktree, name))
  if (commit.code !== 0) return { code: 1, out: `commit failed: ${commit.out}` }
  await deps.runClaude(['rm', rec.sessionId.slice(0, 8)], root)
  const state = readState(root)
  state.sessions[name] = { ...state.sessions[name], status: 'merged' }
  writeState(root, state)
  return { code: 0, out: `${name} merged into ${git(root, 'branch', '--show-current').out}` }
}

if (import.meta.main) {
  const root = (await Bun.$`git rev-parse --show-toplevel`.quiet().nothrow().text()).trim() || process.cwd()
  const res = await mergeAgent(process.argv.slice(2), root, { runClaude })
  console[res.code === 0 ? 'log' : 'error'](res.out)
  process.exit(res.code)
}
