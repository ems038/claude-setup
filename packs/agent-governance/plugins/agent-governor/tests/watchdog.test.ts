import { describe, expect, test } from 'claude-code/testing'
import { Ledger } from '../src/ledger.ts'
import { FIB, nextFib, pointsOf, SP_TOKENS, taskBudget } from '../src/points.ts'
import { evaluateCall, evaluateStep } from '../src/watchdog.ts'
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
    expect([l.ensure('a1').tokens, l.ensure('a2').context, l.taskTokens('T17'), l.phaseTokens]).toEqual([1000, 3000, 4000, 4000])
  })
  test('unknown agents get default limits', () => {
    expect(new Ledger().ensure('w9').role).toBe('workflow')
  })
})

describe('watchdog', () => {
  const fresh = () => {
    const l = new Ledger()
    l.register('a1', 'implementer', 'T17', 'opus', ROSTER.implementer)
    return l
  }
  test('points: loose guard, pauses only past 1.6x the task points (shared by all agents of the task)', () => {
    const l = fresh()
    l.recordStep('a1', u(760_000), '') // over 100 % of 3 SP: shown in the pane, no pause
    expect(evaluateStep(l.ensure('a1'), l.taskTokens('T17'), 3 * SP_TOKENS)).toBe(null)
    l.recordStep('a1', u(440_000), '') // 1.2M = 1.6 x 750k
    expect(evaluateStep(l.ensure('a1'), l.taskTokens('T17'), 3 * SP_TOKENS)?.kind).toBe('points')
  })
  test('no pause on turns or context alone', () => {
    const l = fresh()
    for (let i = 0; i < 50; i++) { l.recordStep('a1', u(160_000 / 50), ''); l.recordCall('a1', 'Edit: a', undefined, `f${i}`) }
    l.ensure('a1').context = 400_000
    expect(evaluateStep(l.ensure('a1'), 1, 3 * SP_TOKENS)).toBe(null)
  })
  test('fires each kind once', () => {
    const l = fresh()
    l.recordStep('a1', u(1_300_000), '')
    expect(evaluateStep(l.ensure('a1'), l.taskTokens('T17'), 3 * SP_TOKENS)?.kind).toBe('points')
    expect(evaluateStep(l.ensure('a1'), l.taskTokens('T17'), 3 * SP_TOKENS)).toBe(null)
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
  test('never pauses for turns: many turns without a file write are not an incident', () => {
    const l = fresh()
    for (let i = 0; i < 40; i++) l.recordStep('a1', u(10), '')
    expect(evaluateStep(l.ensure('a1'), 1, 3 * SP_TOKENS)).toBe(null)
  })
  test('loop: same command 4x', () => {
    const l = fresh()
    let t = null
    for (let i = 0; i < 4; i++) { l.recordCall('a1', 'Bash: bun test', 'bun  test'); t = evaluateCall(l.ensure('a1'), { cmd: 'bun test' }, null) }
    expect(t?.kind).toBe('loop')
  })
  test('scope: write outside allowed paths', () => {
    const l = fresh()
    expect(evaluateCall(l.ensure('a1'), { file: 'apps/x.ts' }, ['apps/core/**'])?.kind).toBe('scope')
    expect(evaluateCall(l.ensure('a1'), { file: 'apps/core/y.ts' }, ['apps/core/**'])).toBe(null)
  })
})
