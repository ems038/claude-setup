// Spend meter: turns Claude Code OTLP/HTTP JSON metrics into one file per session
// (<dir>/<sessionId>.json) and serves them on 127.0.0.1 only. Delta exports add up; cumulative
// exports (aggregationTemporality 2) keep the latest value per token type.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { TOKENS_PER_POINT } from './state.ts'

export const METER_DIR = join(homedir(), '.claude', 'agent-meter')

export type MeterFile = { sessionId: string; byType: Record<string, number>; tokens: number; costUsd: number; updatedAt: string }
type Point = { sessionId: string; metric: 'tokens' | 'cost'; type: string; value: number; cumulative: boolean }

const SLACK = 1.6
const SESSION_ID = /^[A-Za-z0-9_-]{1,128}$/ // used in file names: never a path
const METRICS: Record<string, Point['metric']> = { 'claude_code.token.usage': 'tokens', 'claude_code.cost.usage': 'cost' }

function attrs(list: any[] = []): Record<string, string> {
  return Object.fromEntries(list.map((a) => [a.key, String(a.value?.stringValue ?? a.value?.intValue ?? a.value?.doubleValue ?? '')]))
}

function points(otlp: any): Point[] {
  const out: Point[] = []
  for (const rm of otlp?.resourceMetrics ?? []) {
    const resource = attrs(rm.resource?.attributes)
    for (const sm of rm.scopeMetrics ?? []) for (const m of sm.metrics ?? []) {
      const metric = METRICS[m.name]
      const body = m.sum ?? m.gauge
      if (!metric || !body) continue
      for (const dp of body.dataPoints ?? []) {
        const a = { ...resource, ...attrs(dp.attributes) }
        const sessionId = a['session.id']
        const value = Number(dp.asDouble ?? dp.asInt ?? 0)
        if (!sessionId || !SESSION_ID.test(sessionId) || sessionId === 'agents' || !Number.isFinite(value) || value < 0) continue
        out.push({ sessionId, metric, type: a.type || 'total', value, cumulative: body.aggregationTemporality === 2 })
      }
    }
  }
  return out
}

export function sumTokens(otlp: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  for (const p of points(otlp)) if (p.metric === 'tokens') out[p.sessionId] = (out[p.sessionId] ?? 0) + p.value
  return out
}

export function spState(tokens: number, points: number): 'ok' | 'over' {
  return points > 0 && tokens > SLACK * points * TOKENS_PER_POINT ? 'over' : 'ok'
}

export function readMeter(dir: string, sessionId: string): MeterFile | null {
  if (!SESSION_ID.test(sessionId)) return null
  const file = join(dir, `${sessionId}.json`)
  try {
    return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as MeterFile) : null
  } catch {
    return null // a corrupt file must not stop enforcement for the other sessions
  }
}

export function applyOtlp(otlp: unknown, dir: string): void {
  mkdirSync(dir, { recursive: true })
  const files = new Map<string, MeterFile>()
  for (const p of points(otlp)) {
    const f = files.get(p.sessionId) ?? readMeter(dir, p.sessionId) ?? { sessionId: p.sessionId, byType: {}, tokens: 0, costUsd: 0, updatedAt: '' }
    const key = `${p.metric}:${p.type}`
    f.byType[key] = p.cumulative ? Math.max(f.byType[key] ?? 0, p.value) : (f.byType[key] ?? 0) + p.value
    files.set(p.sessionId, f)
  }
  for (const f of files.values()) {
    const entries = Object.entries(f.byType)
    f.tokens = entries.filter(([k]) => k.startsWith('tokens:')).reduce((s, [, v]) => s + v, 0)
    f.costUsd = entries.filter(([k]) => k.startsWith('cost:')).reduce((s, [, v]) => s + v, 0)
    f.updatedAt = new Date().toISOString()
    const file = join(dir, `${f.sessionId}.json`)
    writeFileSync(`${file}.tmp`, JSON.stringify(f))
    renameSync(`${file}.tmp`, file)
  }
}

export async function forward(url: string, token: string, payload: object, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(payload), signal: AbortSignal.timeout(3000) })
    return res.ok
  } catch {
    return false
  }
}

export type MeterOptions = { port: number; dir: string; pollMs: number; onPoll?: () => Promise<void> }

export function startMeter(o: MeterOptions) {
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: o.port,
    async fetch(req) {
      const path = new URL(req.url).pathname
      if (req.method !== 'POST' || !path.startsWith('/v1/')) return new Response('not found', { status: 404 })
      // application/json only: a browser cannot send it cross-origin without a preflight we never answer
      if (!(req.headers.get('content-type') ?? '').startsWith('application/json')) return new Response('unsupported media type', { status: 415 })
      if (path === '/v1/metrics') {
        try { applyOtlp(await req.json(), o.dir) } catch { return new Response('bad request', { status: 400 }) }
      }
      return Response.json({})
    },
  })
  if (o.pollMs > 0 && o.onPoll) {
    const tick = () => o.onPoll!().catch(() => {}).finally(() => setTimeout(tick, o.pollMs))
    setTimeout(tick, o.pollMs)
  }
  return server
}
