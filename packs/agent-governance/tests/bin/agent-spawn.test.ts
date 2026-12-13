import { expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnAgent, type Deps } from '../../bin/agent-spawn.ts'
import { readState, writeState } from '../../bin/lib/state.ts'

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'spawn-'))
  const agentsDir = join(root, 'agents')
  mkdirSync(agentsDir)
  for (const r of ['implementer', 'code-reviewer']) writeFileSync(join(agentsDir, `${r}.md`), '---\nname: x\n---\n')
  const brief = join(root, 'brief.md')
  writeFileSync(brief, 'Implement the parser.')
  const calls: string[][] = []
  const deps: Deps = {
    agentsDir,
    now: () => '2026-12-13T00:00:00Z',
    runClaude: async (args) => {
      calls.push(args)
      if (args[0] === 'agents') return { code: 0, stdout: JSON.stringify([{ id: '1234abcd', sessionId: '1234abcd-5555-6666', name: 'implementer-t1' }]), stderr: '' }
      return { code: 0, stdout: '  claude attach 1234abcd    open in this terminal\n', stderr: '' }
    },
  }
  return { root, brief, calls, deps }
}

test('spawns a background session with the exact flags and records it', async () => {
  const { root, brief, calls, deps } = setup()
  const res = await spawnAgent(['implementer', 'T1', '--brief', brief, '--paths', 'src/a/', 'tests/a/', '--points', '3'], root, deps)
  expect(res).toEqual({ code: 0, out: 'implementer-t1' })
  const bg = calls[0]
  expect(bg.slice(0, 10)).toEqual(['--bg', '--worktree', 'implementer-t1', '--name', 'implementer-t1', '--agent', 'implementer',
    '--permission-mode', 'bypassPermissions', '--settings'])
  const settings = JSON.parse(bg[10])
  expect(settings.remoteControlAtStartup).toBe(false)
  expect(settings.permissions.deny).toEqual(expect.arrayContaining(['Bash(git push:*)', 'Bash(gh pr create:*)', 'Bash(claude:*)', 'Bash(agent-spawn:*)']))
  const prompt = bg[11]
  expect(prompt.startsWith('[agent-brief] Implement the parser.')).toBe(true)
  expect(prompt).toContain('never push')
  expect(prompt).toContain('src/a/')
  const rec = readState(root).sessions['implementer-t1']
  expect(rec).toMatchObject({ role: 'implementer', task: 'T1', sessionId: '1234abcd-5555-6666', branch: 'worktree-implementer-t1',
    storyPoints: 3, round: 0, status: 'running', ownerInterventions: 0, allowedPaths: ['src/a/', 'tests/a/'] })
  expect(rec.worktree).toBe(join(root, '.claude/worktrees/implementer-t1'))
})

test('refuses a fifth running session', async () => {
  const { root, brief, deps } = setup()
  const sessions: Record<string, any> = {}
  for (const n of ['a', 'b', 'c', 'd']) sessions[`code-reviewer-${n}`] = { name: `code-reviewer-${n}`, role: 'code-reviewer', status: 'running', allowedPaths: [] }
  writeState(root, { run: 'r', sessions })
  const res = await spawnAgent(['implementer', 'T1', '--brief', brief, '--paths', 'src/'], root, deps)
  expect(res.code).toBe(1)
  expect(res.out).toContain('4 agents')
})

test('refuses overlapping writer paths', async () => {
  const { root, brief, deps } = setup()
  writeState(root, { run: 'r', sessions: { 'implementer-t0': { name: 'implementer-t0', role: 'implementer', status: 'running', allowedPaths: ['src/'] } as any } })
  const res = await spawnAgent(['implementer', 'T1', '--brief', brief, '--paths', 'src/a.ts'], root, deps)
  expect(res.code).toBe(1)
  expect(res.out).toContain('overlap')
})

test('refuses a duplicate name and an unknown role', async () => {
  const { root, brief, deps } = setup()
  writeState(root, { run: 'r', sessions: { 'implementer-t1': { name: 'implementer-t1', role: 'implementer', status: 'running', allowedPaths: ['x/'] } as any } })
  expect((await spawnAgent(['implementer', 'T1', '--brief', brief, '--paths', 'y/'], root, deps)).code).toBe(1)
  const unknown = await spawnAgent(['wizard', 'T2', '--brief', brief], root, deps)
  expect(unknown.code).toBe(1)
  expect(unknown.out).toContain('unknown role')
})

test('usage errors exit 2 and a failed spawn leaves no record', async () => {
  const { root, brief, deps } = setup()
  expect((await spawnAgent(['implementer'], root, deps)).code).toBe(2)
  const failing: Deps = { ...deps, runClaude: async () => ({ code: 1, stdout: '', stderr: 'boom' }) }
  const res = await spawnAgent(['implementer', 'T9', '--brief', brief, '--paths', 'z/'], root, failing)
  expect(res.code).toBe(1)
  expect(readState(root).sessions['implementer-t9']).toBeUndefined()
})
