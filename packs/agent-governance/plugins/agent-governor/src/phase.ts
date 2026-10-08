import { parseAgentName } from './names.ts'
import { ROSTER } from './roster.ts'

export type PhaseHeader = {
  plan: string
  phase: number
  name: string
  tasks: number[]
  budget_tokens: number
  role_budgets: Record<string, number>
  fix_rounds_max: number
  gate: string[]
  allowed_paths: Record<string, string[]>
  verify_cmd: string
  approved_by_matej: boolean
  phases?: number[] // multi-phase run: all phase numbers; `phase` = the last one
  task_titles?: Record<string, string>
  story_points?: Record<string, number>
}

export const PHASE_FILE = '.superpowers/runs/current-phase.json'

const REQUIRED: Record<keyof PhaseHeader, string> = {
  plan: 'string', phase: 'number', name: 'string', tasks: 'array', budget_tokens: 'number',
  role_budgets: 'object', fix_rounds_max: 'number', gate: 'array', allowed_paths: 'object',
  verify_cmd: 'string', approved_by_matej: 'boolean',
}

export function parsePhase(text: string): PhaseHeader {
  const raw = JSON.parse(text) as Record<string, unknown>
  for (const [key, kind] of Object.entries(REQUIRED)) {
    const v = raw[key]
    const ok = kind === 'array' ? Array.isArray(v) : typeof v === kind && v !== null
    if (!ok) throw new Error(`invalid phase header: ${key}`)
  }
  const ints = (v: unknown) => Array.isArray(v) && v.every((x) => Number.isInteger(x))
  if (!ints(raw.tasks)) throw new Error('invalid phase header: tasks')
  if (!(raw.gate as unknown[]).every((x) => typeof x === 'string')) throw new Error('invalid phase header: gate')
  if (raw.phases !== undefined && !ints(raw.phases)) throw new Error('invalid phase header: phases')
  if (raw.story_points !== undefined && !Object.values(raw.story_points as object).every((v) => [0, 1, 2, 3, 5, 8, 13, 21, 34].includes(v as number))) throw new Error('invalid phase header: story_points')
  return raw as unknown as PhaseHeader
}

type Decision = { allow: true; managed: boolean } | { allow: false; reason: string }

export function spawnDecision(h: PhaseHeader | null, label: string, phaseTokens: number): Decision {
  if (!h || h.approved_by_matej !== true) return { allow: true, managed: false }
  const id = parseAgentName(label)
  if (!id) return { allow: false, reason: `Phase ${h.phase} is active: dispatch only roster agents named <role>·<task> (got "${label}").` }
  const spec = Object.hasOwn(ROSTER, id.role) ? ROSTER[id.role] : undefined
  if (!spec) return { allow: false, reason: `Unknown role "${id.role}" — not in the roster.` }
  if (phaseTokens >= h.budget_tokens) return { allow: false, reason: `Phase ${h.phase} budget (${h.budget_tokens} tokens) is exhausted. Ask Matej.` }
  if (id.role === 'planner' && id.task === `P${h.phase}`) return { allow: true, managed: true }
  if (spec.taskScoped) {
    const n = Number(id.task.slice(1))
    if (id.task.startsWith('T') && h.tasks.includes(n)) return { allow: true, managed: true }
    return { allow: false, reason: `${label} is not a task of phase ${h.phase} (tasks: ${h.tasks.join(', ')}).` }
  }
  const p = Number(id.task.slice(1))
  if (id.task.startsWith('P') && (h.phases ?? [h.phase]).includes(p) && h.gate.includes(id.role)) return { allow: true, managed: true }
  return { allow: false, reason: `${label} is not in the gate of phase ${h.phase} (gate: ${h.gate.join(', ')}).` }
}

export function allowedPaths(h: PhaseHeader | null, task: string): string[] | null {
  if (!h || !task.startsWith('T')) return null
  return h.allowed_paths[task.slice(1)] ?? null
}

export function matchesGlob(path: string, glob: string): boolean {
  if (/(^|\/)\.\.(\/|$)/.test(path)) return false
  let re = ''
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]
    if (c === '*' && glob[i + 1] === '*') { re += '.*'; i++ }
    else if (c === '*') re += '[^/]*'
    else if ('.+?^${}()|[]\\'.includes(c)) re += `\\${c}`
    else re += c
  }
  return new RegExp(`^${re}$`).test(path)
}
