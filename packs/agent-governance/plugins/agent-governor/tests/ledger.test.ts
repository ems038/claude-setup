import { describe, expect, test } from 'claude-code/testing'
import { Ledger } from '../src/ledger.ts'
import { FIB, nextFib, pointsOf, SP_TOKENS, taskBudget } from '../src/points.ts'
import { ROSTER } from '../src/roster.ts'
import type { PhaseHeader } from '../src/phase.ts'

const u = (n: number) => ({ input_tokens: 0, output_tokens: 0, cache_read_input_tokens: n, cache_creation_input_tokens: 0 })
const H = { story_points: { '17': 3 } } as unknown as PhaseHeader

describe('story points', () => {
  test('fibonacci scale and next step', () => {
    expect(FIB).toEqual([0, 1, 2, 3, 5, 8, 13, 21, 34])
    expect(nextFib(3)).toBe(5)
    expect(nextFib(34)).toBe(55)
  })
  test('task budget from points; gate roles use the role budget', () => {
    expect(taskBudget(H, 'T17', ROSTER.implementer)).toBe(3 * SP_TOKENS)
    expect(taskBudget(H, 'T99', ROSTER.implementer)).toBe(3 * SP_TOKENS) // default 3 SP
    expect(taskBudget(H, 'P4', ROSTER['code-reviewer'])).toBe(ROSTER['code-reviewer'].budgetTokens)
    expect(pointsOf(375_000)).toBe(1.5)
  })
})

describe('ledger', () => {
  test('counts per agent and per task', () => {
    const l = new Ledger()
    l.register('a1', 'implementer', 'T17', 'opus', ROSTER.implementer)
    l.register('a2', 'spec-reviewer', 'T17', 'opus', ROSTER['spec-reviewer'])
    l.recordStep('a1', u(1000), 'hi')
    l.recordStep('a2', u(3000), 'there')
    // cache reads count at 10 % (bin/lib/meter.ts); the context gauge stays raw
    expect([l.ensure('a1').tokens, l.ensure('a2').context, l.taskTokens('T17'), l.phaseTokens]).toEqual([100, 3000, 400, 400])
  })
  test('story-point tokens weigh cache reads at 10 %, everything else in full', () => {
    const l = new Ledger()
    l.register('a1', 'implementer', 'T1', 'opus', ROSTER.implementer)
    l.recordStep('a1', { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 1000, cache_creation_input_tokens: 30 }, '')
    expect([l.ensure('a1').tokens, l.ensure('a1').context, l.taskTokens('T1')]).toEqual([160, 1040, 160])
  })
  test('unknown agents get default limits', () => {
    expect(new Ledger().ensure('w9').role).toBe('workflow')
  })
  test('an agent the harness no longer lists and that has been silent is ended; a listed, fresh or paused one is not', () => {
    let now = 1_000
    const l = new Ledger(() => now)
    for (const id of ['gone', 'listed', 'fresh', 'paused']) l.register(id, 'web-fetch', '-', 'haiku', undefined)
    l.ensure('paused').state = 'paused'
    now += 200_000
    l.recordStep('fresh', u(1), '')
    l.sweep(new Set(['listed']), 120_000)
    expect(l.list().map((a) => [a.id, a.state])).toEqual([['gone', 'done'], ['listed', 'running'], ['fresh', 'running'], ['paused', 'paused']])
    // It ended when it was last heard from, not when the board noticed: its clock stops there.
    expect(l.ensure('gone').endedAt).toBe(1_000)
  })
})
