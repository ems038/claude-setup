import { expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { enforceAll } from '../../bin/agent-enforce.ts'
import { readState, writeState } from '../../bin/lib/state.ts'

function setup(tokens: number | null) {
  const root = mkdtempSync(join(tmpdir(), 'enforce-'))
  const meters = join(root, 'meters')
  mkdirSync(meters)
  const rec = (name: string, sessionId: string) => ({
    name, role: 'implementer', task: name, sessionId, worktree: join(root, '.claude/worktrees', name), branch: `worktree-${name}`,
    storyPoints: 1, round: 0, status: 'running' as const, ownerInterventions: 0, allowedPaths: ['src/'], startedAt: 'x',
  })
  writeState(root, { run: 'r', sessions: { hot: rec('hot', 'aaaaaaaa-1'), cool: rec('cool', 'bbbbbbbb-2') } })
  if (tokens !== null) writeFileSync(join(meters, 'aaaaaaaa-1.json'), JSON.stringify({ sessionId: 'aaaaaaaa-1', byType: {}, tokens, costUsd: 0, updatedAt: 'x' }))
  writeFileSync(join(meters, 'bbbbbbbb-2.json'), JSON.stringify({ sessionId: 'bbbbbbbb-2', byType: {}, tokens: 10, costUsd: 0, updatedAt: 'x' }))
  const calls: string[][] = []
  const deps = { runClaude: async (args: string[]) => { calls.push(args); return { code: 0, stdout: '', stderr: '' } } }
  const agents = [{ sessionId: 'aaaaaaaa-1', cwd: root }, { sessionId: 'bbbbbbbb-2', cwd: root }, { sessionId: 'zzz', cwd: '/nowhere' }]
  return { root, meters, calls, deps, agents }
}

test('an over-budget session is stopped once, marked paused and logged; others untouched', async () => {
  const { root, meters, calls, deps, agents } = setup(400_001)
  expect(await enforceAll(agents, meters, deps)).toEqual(['hot'])
  expect(calls).toEqual([['stop', 'aaaaaaaa']])
  const s = readState(root).sessions
  expect(s.hot.status).toBe('paused')
  expect(s.cool.status).toBe('running')
  expect(readFileSync(join(root, '.superpowers/runs/events.jsonl'), 'utf8')).toContain('over-budget')
  expect(await enforceAll(agents, meters, deps)).toEqual([])
  expect(calls).toHaveLength(1)
})

test('no meter file means no action', async () => {
  const { calls, deps, agents, meters } = setup(null)
  expect(await enforceAll(agents, meters, deps)).toEqual([])
  expect(calls).toEqual([])
})

test('an over-budget agent is stopped when only its worktree is listed as cwd', async () => {
  const { root, meters, calls, deps } = setup(400_001)
  expect(await enforceAll([{ sessionId: 'aaaaaaaa-1', cwd: join(root, '.claude/worktrees/hot') }], meters, deps)).toEqual(['hot'])
  expect(calls).toEqual([['stop', 'aaaaaaaa']])
})
