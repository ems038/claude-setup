import { expect, test } from 'bun:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sendToAgent, type SendDeps } from '../../bin/agent-send.ts'
import { readState, writeState, type SessionRecord } from '../../bin/lib/state.ts'

const UUID = '1234abcd-5555-6666-7777-888899990000'

function setup(status: SessionRecord['status'] = 'done', stopsAfterPolls = 1) {
  const root = mkdtempSync(join(tmpdir(), 'send-'))
  writeState(root, { run: 'r', sessions: { 'implementer-t1': {
    name: 'implementer-t1', role: 'implementer', task: 't1', sessionId: UUID, worktree: '/w', branch: 'worktree-implementer-t1',
    storyPoints: 3, round: 0, status, ownerInterventions: 0, allowedPaths: ['src/'], startedAt: 'x',
  } } })
  const calls: string[][] = []
  let polls = 0
  const deps: SendDeps = {
    sleep: async () => {},
    timeoutMs: 50,
    pollMs: 1,
    runClaude: async (args) => {
      calls.push(args)
      if (args[0] === 'agents') {
        polls++
        return { code: 0, stdout: JSON.stringify([{ id: '1234abcd', sessionId: UUID, pid: polls > stopsAfterPolls ? null : 42 }]), stderr: '' }
      }
      return { code: 0, stdout: '', stderr: '' }
    },
  }
  return { root, calls, deps }
}

test('stops, waits for the process to exit, then resumes the same session without flags', async () => {
  const { root, calls, deps } = setup()
  const res = await sendToAgent(['implementer-t1', '--message', 'fix the parser'], root, deps)
  expect(res.code).toBe(0)
  expect(calls[0]).toEqual(['stop', '1234abcd'])
  expect(calls.at(-1)).toEqual(['--bg', '--resume', UUID, '[manager round 1] fix the parser'])
  expect(readState(root).sessions['implementer-t1']).toMatchObject({ round: 1, status: 'running' })
})

test('rounds go 0→1→2→3 and the fourth re-brief is refused', async () => {
  const { root, deps } = setup()
  for (const n of [1, 2, 3]) {
    expect((await sendToAgent(['implementer-t1', '--message', `m${n}`], root, deps)).code).toBe(0)
    expect(readState(root).sessions['implementer-t1'].round).toBe(n)
  }
  const fourth = await sendToAgent(['implementer-t1', '--message', 'm4'], root, deps)
  expect(fourth.code).toBe(3)
  expect(fourth.out).toContain('round limit')
  expect(readState(root).sessions['implementer-t1'].round).toBe(3)
})

test('unknown or merged sessions exit 1', async () => {
  const { root, deps } = setup('merged')
  expect((await sendToAgent(['implementer-t1', '--message', 'x'], root, deps)).code).toBe(1)
  expect((await sendToAgent(['nobody', '--message', 'x'], root, deps)).code).toBe(1)
})

test('a session that does not stop in time is not re-briefed and keeps its round', async () => {
  const { root, calls, deps } = setup('done', 1_000_000)
  const res = await sendToAgent(['implementer-t1', '--message', 'x'], root, deps)
  expect(res.code).toBe(1)
  expect(res.out).toContain('did not stop')
  expect(calls.some((c) => c[1] === '--resume')).toBe(false)
  expect(readState(root).sessions['implementer-t1'].round).toBe(0)
})
