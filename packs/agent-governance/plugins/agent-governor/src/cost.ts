import type { Usage } from './ledger.ts'

export type Price = { input: number; output: number; cacheRead: number; cacheWrite: number }
// USD per million tokens, list prices (claude-api skill pricing reference); used for the ≈ estimate only.
export const PRICES: Record<'opus' | 'sonnet' | 'haiku' | 'fable', Price> = {
  opus: { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 10 },
  sonnet: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 6 },
  haiku: { input: 1, output: 5, cacheRead: 0.1, cacheWrite: 2 },
  fable: { input: 10, output: 50, cacheRead: 0.25, cacheWrite: 20 },
}
export function family(model: string): keyof typeof PRICES {
  for (const f of ['opus', 'sonnet', 'haiku', 'fable'] as const) if (model.includes(f)) return f
  return 'opus'
}
export function costOf(model: string, u: Usage): number {
  const p = PRICES[family(model)]
  return (u.input_tokens * p.input + u.output_tokens * p.output + u.cache_read_input_tokens * p.cacheRead + u.cache_creation_input_tokens * p.cacheWrite) / 1_000_000
}
export const fmtCost = (usd: number) => `≈$${usd.toFixed(2)}`
export const fmtTokens = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${Math.round(n / 1_000)}k` : String(n))
export function fmtElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000)); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const sec = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}
