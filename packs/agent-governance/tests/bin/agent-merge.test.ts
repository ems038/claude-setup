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

function setup(report: object | null = { status: 'done', summary: 'add parser module' }) {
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
    storyPoints: 3, round: 0, status: 'done', ownerInterventions: 0, allowedPaths: ['src/'], startedAt: 'x',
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
