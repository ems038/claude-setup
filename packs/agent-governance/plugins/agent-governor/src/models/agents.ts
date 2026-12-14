import { fmtCost, fmtElapsed, fmtTokens } from '../cost.ts'
import type { AgentStats } from '../ledger.ts'
import type { PhaseHeader } from '../phase.ts'
import { pointsOf, taskBudget, taskPoints } from '../points.ts'
import { ROSTER } from '../roster.ts'
import { type BoardRow, MAX_ROUNDS } from '../sessions.ts'
import type { AgentCard } from '../ui/molecules/AgentRow.ts'
import type { SessionCard } from '../ui/molecules/SessionRow.ts'
import { progress } from './tasks.ts'

export type PlannedCard = { label: string; weight: string; weightColor: string; model: string; effort: string; after: string; points: string }
export type AgentsModel = {
  title: string; cards: { cost: string; tokens: string; time: string; points: string }
  sessions: SessionCard[]; error: string | null; running: AgentCard[]; finished: AgentCard[]; planned: PlannedCard[]
}

export const WEIGHT: Record<string, [string, string]> = {
  low: ['light', '#3fb950'], medium: ['medium', '#58a6ff'], high: ['careful', '#d29922'], xhigh: ['heavy', '#f85149'], max: ['heavy', '#f85149'],
}
const spec = (role: string) => (Object.hasOwn(ROSTER, role) ? ROSTER[role] : ROSTER.implementer)
const tenth = (n: number) => Math.round(n * 10) / 10
// agent-enforce pauses a session past 1.6× its story points (SLACK in bin/lib/meter.ts; the plugin cannot import it).
const PAUSE_RATIO = 1.6

function sessionLevel(r: BoardRow): SessionCard['level'] {
  const ratio = r.spSpent !== null && r.spTotal ? r.spSpent / r.spTotal : 0
  if (ratio >= PAUSE_RATIO || r.status === 'paused') return 'alert'
  if (ratio >= 1) return 'warn'
  return 'ok'
}

function sessionCard(r: BoardRow): SessionCard {
  return {
    name: r.name, state: r.waitingFor ? `wait: ${r.waitingFor}` : r.state, round: `${r.round}/${MAX_ROUNDS}`,
    points: `SP ${r.spSpent ?? '?'}/${r.spTotal}`, level: sessionLevel(r), status: r.status,
  }
}

// Spent/total story points over all sessions; `?` while any session has no meter reading yet.
function sessionPoints(sessions: BoardRow[]): string {
  const spent = sessions.some((r) => r.spSpent === null) ? '?' : tenth(sessions.reduce((n, r) => n + (r.spSpent ?? 0), 0))
  const total = sessions.reduce((n, r) => n + r.spTotal, 0)
  return `${spent}/${total}`
}

export function agentsModel(input: { agents: AgentStats[]; sessions: BoardRow[]; header: PhaseHeader | null; taskTokens: (task: string) => number; now: number; window: number }): AgentsModel {
  const { agents, header: h, taskTokens, now, window } = input
  const sessions = input.sessions.filter((r) => !r.error)
  const card = (s: AgentStats): AgentCard => {
    const [weight, weightColor] = WEIGHT[s.effort] ?? WEIGHT.medium
    const p = progress(s.tasks)
    const spent = s.task.startsWith('T') ? taskTokens(s.task) : s.tokens
    const budget = taskBudget(h, s.task, spec(s.role))
    const r = spent / budget
    const n = s.task.startsWith('T') ? s.task.slice(1) : ''
    return {
      name: `${s.role}·${s.task}`, title: (n && h?.task_titles?.[n]) || s.title || `${s.role}·${s.task}`, role: s.role, weight, weightColor, model: s.model, effort: s.effort,
      steps: p.total ? `${p.done}/${p.total}${p.current ? ` · ${p.current}` : ''}` : `${s.turns} turns`,
      points: `SP ${pointsOf(spent)}/${pointsOf(budget)} · left ${Math.max(0, pointsOf(budget - spent))}`,
      level: r >= 1 || s.state === 'paused' ? 'alert' : r >= 0.7 ? 'warn' : 'ok',
      ctx: `${Math.round((s.context / window) * 100)}%`, tokens: fmtTokens(s.tokens), cost: fmtCost(s.cost), elapsed: fmtElapsed((s.endedAt ?? now) - s.startedAt),
      ratio: s.state === 'done' ? 1 : p.total ? p.done / p.total : Math.min(1, r), status: s.state,
    }
  }
  const cards = agents.map(card)
  const spawned = new Set(agents.map((s) => s.task))
  const planned: PlannedCard[] = []
  // Session tasks are free-form names, not header task numbers: once sessions run, they are the plan.
  if (h && !sessions.length) {
    h.tasks.forEach((n, i) => {
      if (spawned.has(`T${n}`)) return
      const [weight, weightColor] = WEIGHT[ROSTER.implementer.effort]
      planned.push({ label: `${n}. ${h.task_titles?.[String(n)] ?? `Task ${n}`}`, weight, weightColor, model: ROSTER.implementer.model, effort: ROSTER.implementer.effort, after: i ? `after ${h.tasks[i - 1]}` : 'first', points: `${taskPoints(h, `T${n}`)} SP` })
    })
    for (const role of h.gate) {
      if (!Object.hasOwn(ROSTER, role) || agents.some((s) => s.role === role)) continue
      const [weight, weightColor] = WEIGHT[ROSTER[role].effort]
      planned.push({ label: `Gate: ${role}`, weight, weightColor, model: ROSTER[role].model, effort: ROSTER[role].effort, after: `after ${h.tasks.join(', ')}`, points: '' })
    }
  }
  const total = h ? h.tasks.reduce((n, t) => n + taskPoints(h, `T${t}`), 0) : 0
  const spentAll = h ? h.tasks.reduce((n, t) => n + taskTokens(`T${t}`), 0) : 0
  const start = agents.length ? Math.min(...agents.map((s) => s.startedAt)) : now
  const runPoints = sessions.length ? sessionPoints(sessions) : null
  return {
    title: h?.name ?? 'Agents',
    cards: { cost: fmtCost(agents.reduce((n, s) => n + s.cost, 0)), tokens: fmtTokens(agents.reduce((n, s) => n + s.tokens, 0)), time: fmtElapsed(now - start), points: runPoints ?? (total ? `${pointsOf(spentAll)}/${total}` : '—') },
    sessions: sessions.map(sessionCard), error: input.sessions.find((r) => r.error)?.error ?? null,
    running: cards.filter((c) => c.status === 'running' || c.status === 'paused'),
    finished: cards.filter((c) => c.status === 'done' || c.status === 'stopped'),
    planned,
  }
}
