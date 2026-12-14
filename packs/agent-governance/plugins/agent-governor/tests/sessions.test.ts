import { describe, expect, test } from 'claude-code/testing'
import { agentsModel } from '../src/models/agents.ts'
import type { PhaseHeader } from '../src/phase.ts'
import { type BoardRow, loadSessions, spawnDeny } from '../src/sessions.ts'
import type { Kit } from '../src/ui/kit.ts'
import { AgentsPane } from '../src/ui/organisms/AgentsPane.ts'
import { OverviewPane } from '../src/ui/organisms/OverviewPane.ts'

const ROWS: BoardRow[] = [
  { name: 'implementer-governor', role: 'implementer', task: 'governor', sessionId: 's-1', state: 'working', waitingFor: null, round: 1,
    spSpent: 2.4, spTotal: 5, status: 'running', branch: 'worktree-implementer-governor', lastReport: null, interventions: 0 },
  { name: 'mechanic-docs', role: 'mechanic', task: 'docs', sessionId: 's-2', state: 'blocked', waitingFor: 'permission', round: 0,
    spSpent: null, spTotal: 3, status: 'lost', branch: 'worktree-mechanic-docs', lastReport: 'Q: which path?', interventions: 1 },
]
const fixture = JSON.stringify(ROWS)

// A kit that records elements as plain objects, so a test can read the text a pane draws.
const E = new Proxy({}, { get: (_t, type) => (props: Record<string, unknown>) => ({ type, ...props }) }) as Kit
const texts = (node: unknown): string[] =>
  typeof node === 'string' ? [node] : Array.isArray(node) ? node.flatMap(texts) : node && typeof node === 'object' ? texts((node as { children?: unknown }).children) : []
const nodes = (node: unknown): Record<string, unknown>[] =>
  Array.isArray(node) ? node.flatMap(nodes) : node && typeof node === 'object' ? [node as Record<string, unknown>, ...nodes((node as { children?: unknown }).children)] : []
const model = (sessions: BoardRow[]) => agentsModel({ agents: [], sessions, header: null, taskTokens: () => 0, now: 0, window: 200_000 })

describe('sessions', () => {
  test('loadSessions runs agent-board --json and parses its rows', async () => {
    const calls: string[][] = []
    const rows = await loadSessions(async (cmd) => { calls.push(cmd); return fixture })
    expect(calls).toEqual([['agent-board', '--json']])
    expect(rows).toEqual(ROWS)
  })

  test('malformed output gives no sessions plus one one-line error row', async () => {
    for (const out of ['not json', '{"name":"x"}', '[{"role":"implementer"}]', '[null]']) {
      const rows = await loadSessions(async () => out)
      expect(rows).toHaveLength(1)
      expect(rows[0].error).toMatch(/^agent-board stale: /)
      expect(rows[0].error).not.toContain('\n')
    }
    const failed = await loadSessions(async () => { throw new Error('agent-board: not found\nstack…') })
    expect(failed.map((r) => r.error)).toEqual(['agent-board stale: agent-board: not found'])
  })

  test('a roster role is denied with the agent-spawn hint; built-ins are not', () => {
    expect(spawnDeny('implementer')).toContain('run `agent-spawn implementer <task>` instead')
    expect(spawnDeny('code-reviewer')).toContain('agent-spawn code-reviewer <task>')
    for (const builtIn of ['Explore', 'general-purpose', 'claude-code-guide', 'Plan', '']) expect(spawnDeny(builtIn)).toBe(null)
  })

  // tests/roster.test.ts checks this list against workflows/paper-review.js (no file I/O here: the mod host runs this file)
  test('the paper-review team runs in-process inside its workflow; the dev roster is denied', () => {
    for (const role of ['paper-editor', 'paper-review-manager', 'comment-reviewer', 'citation-reviewer', 'readability-reviewer', 'stats-reviewer']) expect(spawnDeny(role)).toBe(null)
    for (const role of ['implementer', 'mechanic', 'designer', 'motion-designer', 'fixer', 'simplifier', 'code-reviewer', 'security-reviewer',
      'design-reviewer', 'test-analyst', 'failure-hunter', 'spec-reviewer', 'planner', 'explorer']) expect(spawnDeny(role)).toContain(`agent-spawn ${role} <task>`)
  })

  test('a plugin prefix, case or padding does not get a roster role past the deny', () => {
    for (const type of ['superpowers:code-reviewer', 'Code-Reviewer', ' code-reviewer ', 'a:b:CODE-REVIEWER']) expect(spawnDeny(type)).toContain('agent-spawn code-reviewer <task>')
  })

  test('agents model turns board rows into session cards and SP totals', () => {
    const m = model(ROWS)
    expect(m.sessions).toEqual([
      { name: 'implementer-governor', state: 'working', round: '1/3', points: 'SP 2.4/5', level: 'ok', status: 'running' },
      { name: 'mechanic-docs', state: 'wait: permission', round: '0/3', points: 'SP ?/3', level: 'ok', status: 'lost' },
    ])
    expect(m.cards.points).toBe('?/8')
    expect(model([ROWS[0]]).cards.points).toBe('2.4/5')
    expect(m.error).toBe(null)
  })

  test('the error row becomes the model error, not a session', async () => {
    const m = model(await loadSessions(async () => 'oops'))
    expect(m.sessions).toEqual([])
    expect(m.error).toMatch(/^agent-board stale: /)
  })

  test('a failed read after a good one keeps the sessions and shows one dim stale line', async () => {
    const good = await loadSessions(async () => fixture)
    const stale = await loadSessions(async () => { throw new Error('timed out after 5000 ms\nstack') }, good)
    expect(stale.filter((r) => !r.error)).toEqual(ROWS)
    const again = await loadSessions(async () => 'oops', stale)
    expect(again.filter((r) => !r.error)).toEqual(ROWS)
    expect(again.map((r) => r.error).filter(Boolean)).toEqual(['agent-board stale: output is not JSON'])
    const H = { name: 'P', tasks: [1], task_titles: { '1': 'Parser' }, gate: [], story_points: {} } as unknown as PhaseHeader
    const withHeader = (sessions: BoardRow[]) => agentsModel({ agents: [], sessions, header: H, taskTokens: () => 0, now: 0, window: 200_000 })
    const m = withHeader(again)
    expect(m.sessions.map((s) => s.name)).toEqual(['implementer-governor', 'mechanic-docs'])
    expect(m.planned).toEqual([]) // rows were read once: they stand, not the header's plan
    expect(withHeader(await loadSessions(async () => 'oops')).planned.map((p) => p.label)).toEqual(['1. Parser'])
    for (const pane of [AgentsPane(E, m, 60, 'terminal', 'http://x'), OverviewPane(E, m, null, 40, 'terminal')]) {
      expect(nodes(pane).filter((n) => n.children === '! agent-board stale: output is not JSON')).toEqual([expect.objectContaining({ dimColor: true })])
    }
  })

  test('Agents pane rows show name, state, round, SP and status; the error shows as one line', async () => {
    const out = texts(AgentsPane(E, model(ROWS), 60, 'terminal', 'http://x')).join('|')
    for (const s of ['implementer-governor', 'working', 'round 1/3', 'SP 2.4/5', ' running ', 'mechanic-docs', 'wait: permission', 'SP ?/3', ' lost ']) expect(out).toContain(s)
    const bad = texts(AgentsPane(E, model(await loadSessions(async () => 'oops')), 60, 'terminal', 'http://x'))
    expect(bad.filter((t) => t.startsWith('! agent-board stale: '))).toHaveLength(1)
  })

  test('Overview shows the sessions and no files card', () => {
    const out = texts(OverviewPane(E, model(ROWS), null, 40, 'terminal'))
    expect(out).toContain('implementer-governor')
    expect(out).not.toContain('FILES')
  })
})
