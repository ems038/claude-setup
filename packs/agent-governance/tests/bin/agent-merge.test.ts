import { expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mergeAgent, type MergeDeps } from '../../bin/agent-merge.ts'
import { readState, writeState } from '../../bin/lib/state.ts'

const git = (cwd: string, ...args: string[]) => {
  const p = Bun.spawnSync(['git', '-C', cwd, ...args], { env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } })
  return p.stdout.toString().trim()
}

function setup(report: object | null = { status: 'done', summary: 'add parser module' }, allowedPaths = ['src/', 'b.txt']) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'merge-')))
  git(root, 'init', '-q', '-b', 'main')
  writeFileSync(join(root, 'a.txt'), 'base\n')
  git(root, 'add', '-A')
  git(root, 'commit', '-q', '-m', 'init')
  const name = 'implementer-t1'
  const wt = join(root, '.claude/worktrees', name)
  git(root, 'worktree', 'add', '-q', '-b', `worktree-${name}`, wt)
  if (report) {
    mkdirSync(join(wt, '.claude'), { recursive: true })
    writeFileSync(join(wt, '.claude/agent-report.json'), JSON.stringify(report))
  }
  writeState(root, { run: 'r', sessions: { [name]: {
    name, role: 'implementer', task: 't1', sessionId: '1234abcd-5555', worktree: wt, branch: `worktree-${name}`,
    storyPoints: 3, round: 0, status: 'done', ownerInterventions: 0, allowedPaths, startedAt: 'x',
  } } })
  const calls: string[][] = []
  const deps: MergeDeps = { runClaude: async (args) => { calls.push(args); return { code: 0, stdout: '', stderr: '' } } }
  return { root, wt, name, calls, deps }
}

test('squash-merges the agent branch into the current branch with the report summary and removes the session', async () => {
  const { root, wt, name, calls, deps } = setup()
  mkdirSync(join(wt, 'src'))
  writeFileSync(join(wt, 'src/parser.ts'), 'export {}\n')
  git(wt, 'add', 'src')
  git(wt, 'commit', '-q', '-m', 'wip')
  const res = await mergeAgent([name], root, deps)
  expect(res.code).toBe(0)
  expect(git(root, 'log', '-1', '--format=%s')).toBe('feat(t1): add parser module')
  expect(git(root, 'show', '--name-only', '--format=', 'HEAD')).toContain('src/parser.ts')
  expect(git(root, 'show', '--name-only', '--format=', 'HEAD')).not.toContain('agent-report.json')
  expect(readState(root).sessions[name].status).toBe('merged')
  expect(calls).toContainEqual(['rm', '1234abcd'])
})

test('uncommitted agent work is committed on the agent branch before merging', async () => {
  const { root, wt, name, deps } = setup()
  writeFileSync(join(wt, 'b.txt'), 'new\n')
  expect((await mergeAgent([name], root, deps)).code).toBe(0)
  expect(git(root, 'show', '--name-only', '--format=', 'HEAD')).toContain('b.txt')
})

test('a conflict aborts, leaves the root clean and lists the files', async () => {
  const { root, wt, name, calls, deps } = setup()
  writeFileSync(join(wt, 'a.txt'), 'agent\n')
  git(wt, 'commit', '-q', '-am', 'agent change')
  writeFileSync(join(root, 'a.txt'), 'manager\n')
  git(root, 'commit', '-q', '-am', 'manager change')
  const res = await mergeAgent([name], root, deps)
  expect(res.code).toBe(1)
  expect(res.out).toContain('a.txt')
  expect(git(root, 'status', '--porcelain', '--untracked-files=no')).toBe('')
  expect(readState(root).sessions[name].status).toBe('done')
  expect(calls).toEqual([])
})

test('refuses when the root has uncommitted tracked changes or nothing to merge', async () => {
  const { root, name, deps } = setup()
  expect((await mergeAgent([name], root, deps)).out).toContain('nothing to merge')
  writeFileSync(join(root, 'a.txt'), 'dirty\n')
  const dirty = await mergeAgent([name], root, deps)
  expect(dirty.code).toBe(1)
  expect(dirty.out).toContain('uncommitted')
})

test('the branch name is recomputed from the session name, never taken from state', async () => {
  const { root, wt, name, deps } = setup()
  writeFileSync(join(wt, 'b.txt'), 'x\n')
  const s = readState(root)
  s.sessions[name].branch = '--strategy=evil'
  writeState(root, s)
  const res = await mergeAgent([name], root, deps)
  expect(res.code).toBe(0)
  expect(git(root, 'log', '-1', '--format=%s')).toBe('feat(t1): add parser module')
})

test('refuses a branch that touches .claude/ or files outside the allowed paths', async () => {
  const outside = setup()
  writeFileSync(join(outside.wt, 'a.txt'), 'outside the allowed src/\n')
  git(outside.wt, 'commit', '-q', '-am', 'edit outside')
  const r1 = await mergeAgent([outside.name], outside.root, outside.deps)
  expect(r1.code).toBe(1)
  expect(r1.out).toContain('outside allowed paths: a.txt')
  const dotclaude = setup()
  mkdirSync(join(dotclaude.wt, '.claude'), { recursive: true })
  writeFileSync(join(dotclaude.wt, '.claude/settings.json'), '{"hooks":{}}')
  git(dotclaude.wt, 'add', '-f', '.claude/settings.json')
  git(dotclaude.wt, 'commit', '-q', '-m', 'sneaky hook')
  const r2 = await mergeAgent([dotclaude.name], dotclaude.root, dotclaude.deps)
  expect(r2.code).toBe(1)
  expect(r2.out).toContain('.claude/settings.json')
  expect(git(dotclaude.root, 'status', '--porcelain', '--untracked-files=no')).toBe('')
})

// --- deferred minors -----------------------------------------------------------------------------

test('integration commits keep the user identity, slug the scope and stop a running session first', async () => {
  const { root, wt, name, calls, deps } = setup()
  git(root, 'config', 'user.name', 'Matej')
  git(root, 'config', 'user.email', 'm@example.com')
  const s = readState(root)
  s.sessions[name] = { ...s.sessions[name], status: 'running', task: 'T 17/a·b' }
  writeState(root, s)
  writeFileSync(join(wt, 'b.txt'), 'x\n')
  const env = { ...process.env }
  delete env.GIT_AUTHOR_NAME; delete env.GIT_AUTHOR_EMAIL; delete env.GIT_COMMITTER_NAME; delete env.GIT_COMMITTER_EMAIL
  const res = await mergeAgent([name], root, deps, env)
  expect(res.code).toBe(0)
  expect(git(root, 'log', '-1', '--format=%an|%s')).toBe('Matej|feat(t-17-a-b): add parser module')
  expect(calls[0]).toEqual(['stop', '1234abcd'])
})

test('a failed merge restores the original branch and a failed commit leaves nothing staged', async () => {
  const { root, wt, name, deps } = setup()
  git(root, 'branch', 'other')
  writeFileSync(join(wt, 'a.txt'), 'outside\n')
  git(wt, 'commit', '-q', '-am', 'outside paths')
  expect((await mergeAgent([name, '--into', 'other'], root, deps)).code).toBe(1)
  expect(git(root, 'branch', '--show-current')).toBe('main')
  const second = setup()
  writeFileSync(join(second.wt, 'b.txt'), 'x\n')
  mkdirSync(join(second.root, '.git/hooks'), { recursive: true })
  writeFileSync(join(second.root, '.git/hooks/pre-commit'), '#!/bin/sh\nexit 1\n')
  Bun.spawnSync(['chmod', '+x', join(second.root, '.git/hooks/pre-commit')])
  expect((await mergeAgent([second.name], second.root, second.deps)).code).toBe(1)
  expect(git(second.root, 'status', '--porcelain', '--untracked-files=no')).toBe('')
})

test('after a successful squash the session is removed even though its branch commits were never pushed', async () => {
  const { root, wt, name, calls } = setup()
  writeFileSync(join(wt, 'b.txt'), 'x\n')
  const deps: MergeDeps = { runClaude: async (args) => {
    calls.push(args)
    if (args[0] === 'rm' && args.length === 2) return { code: 0, stdout: 'kept 1234abcd — its worktree is still at …\n  discard the worktree and its commits: claude rm 1234abcd --discard-unpushed ae534939c5bc@539ad8b5\n', stderr: '' }
    return { code: 0, stdout: '', stderr: '' }
  } }
  expect((await mergeAgent([name], root, deps)).code).toBe(0)
  expect(calls).toContainEqual(['rm', '1234abcd', '--discard-unpushed', 'ae534939c5bc@539ad8b5'])
})
