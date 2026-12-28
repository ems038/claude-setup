import { expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { attentionPanes, boardRows, counts, forwardPayload, listAgents, renderTable, type BoardRow } from '../../bin/agent-board.ts'
import { writeState } from '../../bin/lib/state.ts'

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'board-'))
  const meters = join(root, 'meters')
  mkdirSync(meters)
  const rec = (name: string, sessionId: string, status: 'running' | 'merged' = 'running') => ({
    name, role: name.split('-')[0], task: name.split('-').at(-1)!, sessionId, worktree: join(root, '.claude/worktrees', name),
    branch: `worktree-${name}`, storyPoints: 2, round: 1, status, ownerInterventions: 1, allowedPaths: ['src/'], startedAt: 'x',
  })
  writeState(root, { run: 'r', sessions: {
    'implementer-parser-with-a-very-long-task-name': rec('implementer-parser-with-a-very-long-task-name', 'aaaaaaaa-1'),
    'code-reviewer-p1': rec('code-reviewer-p1', 'bbbbbbbb-2'),
    'mechanic-old': rec('mechanic-old', 'cccccccc-3', 'merged'),
  } })
  writeFileSync(join(meters, 'aaaaaaaa-1.json'), JSON.stringify({ sessionId: 'aaaaaaaa-1', byType: {}, tokens: 300_000, costUsd: 0, updatedAt: 'x' }))
  const wt = join(root, '.claude/worktrees/implementer-parser-with-a-very-long-task-name/.claude')
  mkdirSync(wt, { recursive: true })
  writeFileSync(join(wt, 'agent-report.json'), JSON.stringify({ status: 'done', summary: 'parser done, 12 tests green and a very long tail that must be cut off at the edge' }))
  const agents = [{ id: 'aaaaaaaa', sessionId: 'aaaaaaaa-1', state: 'done', waitingFor: null }]
  return { root, meters, agents }
}

test('joins run state, claude agents and meters into rows', () => {
  const { root, meters, agents } = setup()
  const rows = boardRows(root, agents, meters)
  const impl = rows.find((r) => r.name.startsWith('implementer'))!
  expect(impl).toMatchObject({ role: 'implementer', state: 'done', round: 1, spSpent: 1.2, spTotal: 2, status: 'running', interventions: 1 })
  expect(impl.lastReport?.startsWith('parser done')).toBe(true)
  const rev = rows.find((r) => r.name === 'code-reviewer-p1')!
  expect(rev.status).toBe('lost')
  expect(rev.spSpent).toBeNull()
  expect(rows.find((r) => r.name === 'mechanic-old')!.status).toBe('merged')
})

test('claude agents runs only when the run state has sessions', () => {
  const calls: string[][] = []
  const spawn = (argv: string[]) => { calls.push(argv); return '[{"id":"aaaaaaaa"}]' }
  expect(listAgents(mkdtempSync(join(tmpdir(), 'no-run-')), spawn)).toEqual([])
  expect(calls).toEqual([])
  const { root } = setup()
  expect(listAgents(root, spawn)).toEqual([{ id: 'aaaaaaaa' }])
  expect(calls).toEqual([['claude', 'agents', '--json', '--cwd', root]])
})

test('the table fits 80 columns and shows unknown spend as ?', () => {
  const { root, meters, agents } = setup()
  const lines = renderTable(boardRows(root, agents, meters)).split('\n')
  for (const l of lines) expect(l.length).toBeLessThanOrEqual(80)
  expect(lines.find((l) => l.startsWith('code-reviewer-p1'))).toContain('?/2')
})

test('counts summarise working, blocked and done for the status line', () => {
  const rows = [{ state: 'working' }, { state: 'blocked' }, { state: 'done' }, { state: 'working' }] as BoardRow[]
  expect(counts(rows)).toBe('W2 B1 D1')
})

test('attention panes are tagged @agent, open for blocked or waiting agents, at most 3, never twice, only with room', () => {
  const calls: string[][] = []
  const tmux = (height: string) => (args: string[]) => {
    calls.push(args)
    if (args[0] === 'list-panes') return 'code-reviewer-p1\n\n'
    if (args[0] === 'display-message') return height
    return '%9'
  }
  const row = (name: string, state: string, waitingFor: string | null = null) => ({ name, state, waitingFor, status: 'running', sessionId: `${name}0000-id` }) as BoardRow
  const rows = [row('a1', 'blocked'), row('code-reviewer-p1', 'blocked'), row('a2', 'working', 'permission'), row('a3', 'done')]
  attentionPanes(rows, tmux('60'))
  expect(calls[0]).toEqual(['list-panes', '-a', '-F', '#{@agent}'])
  const splits = calls.filter((c) => c[0] === 'split-window')
  expect(splits).toHaveLength(2)
  expect(splits[0].at(-1)).toBe('claude attach a10000-i')
  expect(calls).toContainEqual(['set-option', '-p', '-t', '%9', '@agent', 'a1'])
  calls.length = 0
  attentionPanes(rows, tmux('30'))
  expect(calls.filter((c) => c[0] === 'split-window')).toHaveLength(0)
})

test('agent-controlled text cannot carry terminal escape sequences', () => {
  const row = { name: 'a\x1b[2Jb', state: 'done', waitingFor: null, round: 0, spSpent: 1, spTotal: 2, status: 'done', lastReport: 'ok\x1b]52;c;ZXZpbA==\x07evil\x9b', sessionId: 'x' } as unknown as BoardRow
  const out = renderTable([row])
  expect(out).not.toMatch(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/)
  expect(out).toContain('okevil')
})

test('forwardPayload: board rows of agent sessions only — no merged rows, no raw `claude agents` rows of other sessions', () => {
  const { root } = setup()
  const meters = join(root, 'meters')
  const other = mkdtempSync(join(tmpdir(), 'not-a-run-')) // an ordinary Claude session elsewhere on the Mac
  const agents = [
    { id: 'aaaaaaaa', sessionId: 'aaaaaaaa-1', state: 'working', waitingFor: null, cwd: root, pid: 42, name: 'implementer-x' },
    { id: 'zzzzzzzz', sessionId: 'zzzzzzzz-9', state: 'working', waitingFor: null, cwd: other, pid: 7, name: 'my-chat' },
  ]
  const payload = forwardPayload(agents, meters)
  const names = payload.agents.map((r) => r.name).sort()
  expect(names).toEqual(['code-reviewer-p1', 'implementer-parser-with-a-very-long-task-name'])
  const row = payload.agents.find((r) => r.name.startsWith('implementer'))!
  expect({ role: row.role, round: row.round, spTotal: row.spTotal, spSpent: row.spSpent, state: row.state }).toEqual({ role: 'implementer', round: 1, spTotal: 2, spSpent: 1.2, state: 'working' })
  expect(JSON.stringify(payload)).not.toContain('my-chat')
  expect(JSON.stringify(payload)).not.toContain('"pid"')
})

test('forwardPayload: report text is cleaned and capped at 200; local-only projects (.claude/vault.json) are never forwarded', () => {
  const { root, meters } = setup()
  const wt = join(root, '.claude/worktrees/implementer-parser-with-a-very-long-task-name/.claude')
  writeFileSync(join(wt, 'agent-report.json'), JSON.stringify({ status: 'done', summary: `ok\x1b]52;c;ZXZpbA==\x07\x9b${'x'.repeat(500)}` }))
  const agents = [{ id: 'aaaaaaaa', sessionId: 'aaaaaaaa-1', state: 'working', waitingFor: null, cwd: root }]
  const report = forwardPayload(agents, meters).agents.find((r) => r.name.startsWith('implementer'))!.lastReport!
  expect(report).not.toMatch(/[\x00-\x1f\x7f-\x9f]/)
  expect(report.startsWith('okxxx')).toBe(true)
  expect(report).toHaveLength(200)
  writeFileSync(join(root, '.claude/vault.json'), JSON.stringify({ path: 'vault', reason: 'client NDA' }))
  expect(forwardPayload(agents, meters).agents).toEqual([])
})

test('forwardPayload: a running agent reports its worktree as cwd; its run is found, a local-only project still stays local', () => {
  const { root, meters } = setup()
  const cwd = join(root, '.claude/worktrees/implementer-parser-with-a-very-long-task-name')
  const agents = [{ id: 'aaaaaaaa', sessionId: 'aaaaaaaa-1', state: 'working', waitingFor: null, cwd }]
  expect(forwardPayload(agents, meters).agents.find((r) => r.name.startsWith('implementer'))?.state).toBe('working')
  writeFileSync(join(root, '.claude/vault.json'), '{}')
  expect(forwardPayload(agents, meters).agents).toEqual([])
})
