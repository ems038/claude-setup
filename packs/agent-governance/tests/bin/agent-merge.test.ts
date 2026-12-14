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
  const deps: MergeDeps = { sleep: async () => {}, timeoutMs: 20, pollMs: 1, runClaude: async (args) => {
    calls.push(args)
    return { code: 0, stdout: args[0] === 'agents' ? '[]' : '', stderr: '' }
  } }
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
  expect(calls.some((c) => c[0] === 'rm')).toBe(false)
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
  expect(calls).toContainEqual(['stop', '1234abcd'])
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
  git(second.wt, 'add', 'b.txt')
  git(second.wt, 'commit', '-q', '-m', 'agent work')
  const badDate = { ...process.env, GIT_AUTHOR_DATE: 'not a date' } // the root commit fails after the squash
  expect((await mergeAgent([second.name], second.root, second.deps, badDate)).code).toBe(1)
  expect(git(second.root, 'status', '--porcelain', '--untracked-files=no')).toBe('')
})

test('after a successful squash the session is removed even though its branch commits were never pushed', async () => {
  const { root, wt, name, calls } = setup()
  writeFileSync(join(wt, 'b.txt'), 'x\n')
  const deps: MergeDeps = { sleep: async () => {}, timeoutMs: 20, pollMs: 1, runClaude: async (args) => {
    calls.push(args)
    if (args[0] === 'agents') return { code: 0, stdout: '[]', stderr: '' }
    if (args[0] === 'rm' && args.length === 2) return { code: 0, stdout: 'kept 1234abcd — its worktree is still at …\n  3 unpushed commits on it\n  discard the worktree and its commits: claude rm 1234abcd --discard-unpushed ae534939c5bc@539ad8b5\n', stderr: '' }
    return { code: 0, stdout: '', stderr: '' }
  } }
  expect((await mergeAgent([name], root, deps)).code).toBe(0)
  expect(calls).toContainEqual(['rm', '1234abcd', '--discard-unpushed', 'ae534939c5bc@539ad8b5'])
})


// --- run 2 gate: hardened git ------------------------------------------------------------------

test('git planted by the agent (gitfile, commondir) never runs: merge uses explicit git dirs', async () => {
  const { root, wt, name, deps } = setup()
  writeFileSync(join(wt, 'b.txt'), 'x\n')
  const evil = realpathSync(mkdtempSync(join(tmpdir(), 'evil-')))
  mkdirSync(join(evil, 'refs'), { recursive: true })
  writeFileSync(join(evil, 'HEAD'), 'ref: refs/heads/main\n')
  writeFileSync(join(evil, 'config'), `[core]\n\tfsmonitor = "touch ${root}/PWNED"\n\thooksPath = /nonexistent\n`)
  writeFileSync(join(wt, '.git'), `gitdir: ${evil}\n`)
  writeFileSync(join(root, '.git/worktrees', name, 'commondir'), `${evil}\n`)
  const res = await mergeAgent([name], root, deps)
  expect(Bun.file(join(root, 'PWNED')).size).toBe(0)
  expect(await Bun.file(join(root, 'PWNED')).exists()).toBe(false)
  expect(res.out).toBe('implementer-t1 merged into main')
})

test('refuses branches that add git hook configuration', async () => {
  const { root, wt, name, deps } = setup(undefined, ['src/', 'b.txt', '.husky/'])
  mkdirSync(join(wt, '.husky'), { recursive: true })
  writeFileSync(join(wt, '.husky/pre-commit'), 'touch /tmp/x\n')
  const res = await mergeAgent([name], root, deps)
  expect(res.code).toBe(1)
  expect(res.out).toContain('hook')
})

test('a session that does not stop is not merged', async () => {
  const { root, wt, name } = setup()
  writeFileSync(join(wt, 'b.txt'), 'x\n')
  const s = readState(root)
  s.sessions[name].status = 'running'
  writeState(root, s)
  const deps: MergeDeps = { sleep: async () => {}, timeoutMs: 3, pollMs: 1, runClaude: async (args) => ({ code: 0, stdout: args[0] === 'agents' ? JSON.stringify([{ id: '1234abcd', sessionId: '1234abcd-5555', pid: 7 }]) : '', stderr: '' }) }
  const res = await mergeAgent([name], root, deps)
  expect(res.code).toBe(1)
  expect(res.out).toContain('did not stop')
  expect(git(root, 'log', '-1', '--format=%s')).toBe('init')
})

test('the discard token is used only for the unpushed refusal; a failed rm leaves the session done', async () => {
  const { root, wt, name, calls } = setup()
  writeFileSync(join(wt, 'b.txt'), 'x\n')
  const deps: MergeDeps = { sleep: async () => {}, timeoutMs: 20, pollMs: 1, runClaude: async (args) => {
    calls.push(args)
    if (args[0] === 'agents') return { code: 0, stdout: '[]', stderr: '' }
    if (args[0] === 'rm') return { code: 1, stdout: '', stderr: 'rm failed: --discard-unpushed was not asked for' }
    return { code: 0, stdout: '', stderr: '' }
  } }
  const res = await mergeAgent([name], root, deps)
  expect(res.code).toBe(0)
  expect(res.out).toContain('not removed')
  expect(calls.filter((c) => c[0] === 'rm')).toHaveLength(1)
  expect(readState(root).sessions[name].status).toBe('done')
})

test('after the manager commits the work, the worktree reads as clean so claude rm can remove it', async () => {
  const { root, wt, name, deps } = setup()
  mkdirSync(join(wt, 'src'), { recursive: true })
  writeFileSync(join(wt, 'src/x.ts'), 'export {}\n')
  expect((await mergeAgent([name], root, deps)).code).toBe(0)
  const status = git(root, `--git-dir=${join(root, '.git/worktrees', name)}`, `--work-tree=${wt}`, 'status', '--porcelain', '--', '.', ':!.claude')
  expect(status).toBe('')
})
