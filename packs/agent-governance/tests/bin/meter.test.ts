import { expect, test } from 'bun:test'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyOtlp, forward, Forwarder, forwardProblem, readMeter, spState, startMeter, sumTokens } from '../../bin/lib/meter.ts'

const attr = (key: string, v: string) => ({ key, value: { stringValue: v } })
const point = (session: string, type: string, value: number) => ({ attributes: [attr('session.id', session), attr('type', type)], asDouble: value })
const otlp = (temporality: number, points: object[], name = 'claude_code.token.usage') => ({
  resourceMetrics: [{ scopeMetrics: [{ metrics: [{ name, sum: { aggregationTemporality: temporality, isMonotonic: true, dataPoints: points } }] }] }],
})

test('sumTokens weighs cache reads at their price (10 %): spend, not re-reads, drives story points', () => {
  const body = otlp(1, [point('s1', 'input', 100), point('s1', 'output', 50), point('s1', 'cacheRead', 1000), point('s1', 'cacheCreation', 20), point('s2', 'input', 7)])
  expect(sumTokens(body)).toEqual({ s1: 270, s2: 7 })
})

test('a meter file keeps raw cache reads visible and counts them at 10 % (2.7 M raw cache reads paused a 5 SP agent after 5 minutes)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'meter-'))
  applyOtlp(otlp(1, [point('s1', 'input', 72270), point('s1', 'output', 25914), point('s1', 'cacheRead', 2710722), point('s1', 'cacheCreation', 94533)]), dir)
  const f = JSON.parse(readFileSync(join(dir, 's1.json'), 'utf8'))
  expect(f.tokens).toBe(463789)
  expect(Object.keys(f.byType).some((k) => k.startsWith('tokens:cacheRead'))).toBe(true)
})

test('delta exports add up, cumulative exports keep the latest value', () => {
  const dir = mkdtempSync(join(tmpdir(), 'meter-'))
  applyOtlp(otlp(1, [point('s1', 'input', 100)]), dir)
  applyOtlp(otlp(1, [point('s1', 'input', 100)]), dir)
  expect(JSON.parse(readFileSync(join(dir, 's1.json'), 'utf8')).tokens).toBe(200)
  applyOtlp(otlp(2, [point('s2', 'input', 300)]), dir)
  applyOtlp(otlp(2, [point('s2', 'input', 350)]), dir)
  expect(JSON.parse(readFileSync(join(dir, 's2.json'), 'utf8')).tokens).toBe(350)
  applyOtlp(otlp(1, [point('s1', 'n/a', 0.42)], 'claude_code.cost.usage'), dir)
  expect(JSON.parse(readFileSync(join(dir, 's1.json'), 'utf8')).costUsd).toBeCloseTo(0.42)
})

test('spState flips to over above 1.6 × points × 250k', () => {
  expect(spState(400_000, 1)).toBe('ok')
  expect(spState(400_001, 1)).toBe('over')
  expect(spState(0, 0)).toBe('ok')
})

test('the server binds 127.0.0.1 and writes meter files from OTLP posts', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'meter-'))
  const server = startMeter({ port: 0, dir, pollMs: 0 })
  try {
    expect(server.hostname).toBe('127.0.0.1')
    const res = await fetch(`http://127.0.0.1:${server.port}/v1/metrics`, { method: 'POST', body: JSON.stringify(otlp(1, [point('s9', 'output', 5)])), headers: { 'content-type': 'application/json' } })
    expect(res.status).toBe(200)
    expect(JSON.parse(readFileSync(join(dir, 's9.json'), 'utf8')).tokens).toBe(5)
    expect((await fetch(`http://127.0.0.1:${server.port}/v1/logs`, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } })).status).toBe(200)
  } finally {
    server.stop(true)
  }
})

test('session ids that are not plain ids are ignored (no path traversal)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'meter-'))
  const evil = `../../escape-${crypto.randomUUID()}`
  applyOtlp(otlp(1, [point(evil, 'input', 1), point('ok-id_1', 'input', 2)]), dir)
  expect(existsSync(join(dir, `${evil}.json`))).toBe(false)
  expect(existsSync(join(dir, 'ok-id_1.json'))).toBe(true)
  expect(sumTokens(otlp(1, [point('a/b', 'input', 1)]))).toEqual({})
})

test('the server rejects non-JSON content types (browser simple requests)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'meter-'))
  const server = startMeter({ port: 0, dir, pollMs: 0 })
  try {
    const res = await fetch(`http://127.0.0.1:${server.port}/v1/metrics`, { method: 'POST', body: JSON.stringify(otlp(1, [point('s1', 'input', 1)])), headers: { 'content-type': 'text/plain' } })
    expect(res.status).toBe(415)
    expect(existsSync(join(dir, 's1.json'))).toBe(false)
  } finally {
    server.stop(true)
  }
})

test('forwarding to an unreachable target never throws', async () => {
  const ok = await forward('http://127.0.0.1:1/ingest', 'tok', { agents: [], meters: {} })
  expect(ok).toBe(false)
  expect(existsSync('/nonexistent')).toBe(false)
})

test('bad values are ignored: NaN, negative, cumulative going backwards; a corrupt file reads as missing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'meter-'))
  applyOtlp(otlp(2, [point('s1', 'input', 500)]), dir)
  applyOtlp(otlp(2, [point('s1', 'input', 100)]), dir)
  applyOtlp(otlp(1, [point('s1', 'output', -50), { attributes: [attr('session.id', 's1'), attr('type', 'output')], asInt: 'abc' }]), dir)
  expect(JSON.parse(readFileSync(join(dir, 's1.json'), 'utf8')).tokens).toBe(500)
  applyOtlp(otlp(1, [point('agents', 'input', 1)]), dir)
  expect(existsSync(join(dir, 'agents.json'))).toBe(false)
  writeFileSync(join(dir, 's2.json'), '{corrupt')
  expect(readMeter(dir, 's2')).toBeNull()
})

test('requests with a non-loopback Host header are refused (DNS rebinding)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'meter-'))
  const server = startMeter({ port: 0, dir, pollMs: 0 })
  try {
    const res = await fetch(`http://127.0.0.1:${server.port}/v1/metrics`, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json', host: 'evil.example' } })
    expect(res.status).toBe(421)
  } finally {
    server.stop(true)
  }
})

test('cumulative totals keep models apart', () => {
  const dir = mkdtempSync(join(tmpdir(), 'meter-'))
  const withModel = (model: string, v: number) => ({ attributes: [attr('session.id', 's1'), attr('type', 'input'), attr('model', model)], asDouble: v })
  applyOtlp(otlp(2, [withModel('opus', 100), withModel('sonnet', 40)]), dir)
  expect(JSON.parse(readFileSync(join(dir, 's1.json'), 'utf8')).tokens).toBe(140)
})

test('poll errors are logged, not swallowed', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'meter-'))
  const logged: string[] = []
  const server = startMeter({ port: 0, dir, pollMs: 5, onPoll: async () => { throw new Error('agents listing failed') }, log: (m) => logged.push(m) })
  await Bun.sleep(40)
  server.stop(true)
  expect(logged.some((m) => m.includes('agents listing failed'))).toBe(true)
})

test('forwarding needs a token and https unless the target is loopback, and backs off after failures', async () => {
  expect(forwardProblem('http://example.com/ingest', 'tok')).toContain('https')
  expect(forwardProblem('https://aios.example/ingest', '')).toContain('token')
  expect(forwardProblem('http://127.0.0.1:8000/ingest', 'tok')).toBeNull()
  let now = 0
  let calls = 0
  const f = new Forwarder('http://127.0.0.1:1/x', 'tok', () => now, async () => { calls++; throw new Error('down') })
  await f.send({})
  await f.send({})
  expect(calls).toBe(1)
  now = 10_000
  await f.send({})
  expect(calls).toBe(2)
})

test('the forwarder never follows redirects with the bearer token', async () => {
  let init: RequestInit | undefined
  await forward('https://aios.example/x', 'tok', {}, (async (_u: string, i: RequestInit) => { init = i; return new Response('{}') }) as unknown as typeof fetch)
  expect(init?.redirect).toBe('error')
})
