import { describe, expect, test } from 'claude-code/testing'
import { Ledger } from '../src/ledger.ts'
import { buildPacket, PACKET_MAX } from '../src/packet.ts'
import { completionText, parseVerdict } from '../src/manager.ts'
import { applyDecision, mapAnswer, OPTIONS, serial } from '../src/decide.ts'
import { ROSTER } from '../src/roster.ts'

const t = { kind: 'loop' as const, detail: '"bun test" ×5' }
describe('manager', () => {
  test('packet under cap with 10 calls', () => {
    const l = new Ledger(); const s = l.register('a1', 'implementer', 'T1', 'opus', ROSTER.implementer)
    for (let i = 0; i < 30; i++) l.recordCall('a1', `Bash: ${'x'.repeat(500)} ${i}`)
    s.lastAnswer = 'y'.repeat(20_000)
    const p = buildPacket(s, t, { goal: 'g', allowed: null, points: 3, spent: 3.1 })
    expect(p.length <= PACKET_MAX).toBe(true)
    expect(JSON.parse(p).last_tool_calls.length).toBe(10)
  })
  test('verdict: fenced JSON, failure and garbage still pause (review focus 4)', () => {
    expect(parseVerdict('```json\n{"creep": true, "kind": "loop", "evidence": "e", "recommendation": "stop"}\n```', null, t).kind).toBe('loop')
    expect(parseVerdict(null, 'overloaded', t).evidence).toContain('manager unavailable')
    expect(parseVerdict('I think it loops', null, t).evidence).toContain('I think it loops')
  })
  test('model reply is a result object, not a string: answered text parses, a refusal still pauses', () => {
    const ok = completionText({ isAnswered: true, text: '{"creep": false, "kind": "none", "evidence": "e", "recommendation": "continue"}' })
    expect(parseVerdict(ok.raw, ok.error, t).creep).toBe(false)
    const no = completionText({ isAnswered: false, reason: 'api-error' })
    expect(parseVerdict(no.raw, no.error, t).evidence).toContain('manager unavailable (api-error)')
  })
  test('decisions', () => {
    expect(mapAnswer(OPTIONS[1])).toEqual({ kind: 'raise' })
    expect(mapAnswer('use the helper')).toEqual({ kind: 'redirect', text: 'use the helper' })
    const s = new Ledger().register('a1', 'implementer', 'T1', 'opus', ROSTER.implementer)
    expect(applyDecision(s, { kind: 'stop', replan: false })?.deny).toContain('STOP')
    expect(s.state).toBe('stopped')
  })
  test('dialogs are serialized (review focus 3)', async () => {
    const order: string[] = []
    const job = (n: string, ms: number) => serial(async () => { order.push(`s${n}`); await new Promise((r) => setTimeout(r, ms)); order.push(`e${n}`) })
    await Promise.all([job('a', 20), job('b', 1)])
    expect(order).toEqual(['sa', 'ea', 'sb', 'eb'])
  })
})
