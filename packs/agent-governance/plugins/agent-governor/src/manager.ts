import type { Trigger } from './watchdog.ts'

export type Verdict = { creep: boolean; kind: string; evidence: string; recommendation: string }

export const MANAGER_SYSTEM = `You are the manager of a team of coding agents. You get one incident packet about one
agent: task brief with story points, metrics, last tool calls, an excerpt of its last message.
Judge only from the packet. Is the agent creeping (looping, drifting outside its brief or paths,
burning points without progress, doing another role's work)? Reply with JSON only:
{"creep": boolean, "kind": "loop|scope|drift|points|none", "evidence": "<= 2 sentences citing packet facts",
 "recommendation": "continue|more-points|redirect: <instruction>|stop|replan"}`

// `$.model.complete` always resolves a result object, never a bare string: unwrap it for parseVerdict.
export function completionText(r: { isAnswered: boolean; text?: string; reason?: string }): { raw: string | null; error: string | null } {
  return r.isAnswered ? { raw: r.text ?? '', error: null } : { raw: null, error: r.reason ?? 'no reply' }
}

// Pure: the model call itself happens in register.ts (mods rule: `$` never crosses an import).
export function parseVerdict(raw: string | null, error: string | null, t: Trigger): Verdict {
  if (error !== null || raw === null) return { creep: true, kind: t.kind, evidence: `manager unavailable (${(error ?? 'no reply').slice(0, 120)}); trigger: ${t.detail}`, recommendation: 'review' }
  try {
    const m = raw.match(/\{[\s\S]*\}/)
    const v = JSON.parse(m ? m[0] : raw) as Verdict
    if (typeof v.creep === 'boolean' && typeof v.evidence === 'string') return v
  } catch { /* fall through */ }
  return { creep: true, kind: t.kind, evidence: `unparsed manager reply: ${raw.slice(0, 300)}`, recommendation: 'review' }
}
