export type TaskItem = { id: string; subject: string; status: 'pending' | 'in_progress' | 'completed'; active?: string; step?: string; ratio?: number }
export type TaskList = { items: TaskItem[] }
export const emptyTasks = (): TaskList => ({ items: [] })
const STATUS = new Set(['pending', 'in_progress', 'completed'])
const st = (v: unknown, d: TaskItem['status']) => (STATUS.has(String(v)) ? (v as TaskItem['status']) : d)

/** Reads `metadata.progress` from a TaskUpdate: "3/5", { done, total } or a fraction 0..1. */
export function parseProgress(v: unknown): { step?: string; ratio: number } | null {
  const clamp = (r: number) => Math.max(0, Math.min(1, r))
  if (typeof v === 'number' && Number.isFinite(v)) return { ratio: clamp(v) }
  const pair = typeof v === 'string' ? /^\s*(\d+)\s*\/\s*(\d+)\s*$/.exec(v) : null
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : null
  const done = pair ? Number(pair[1]) : Number(o?.done)
  const total = pair ? Number(pair[2]) : Number(o?.total)
  if (!Number.isFinite(done) || !Number.isFinite(total) || total <= 0) return null
  return { step: `${done}/${total}`, ratio: clamp(done / total) }
}

export function taskReducer(list: TaskList, tool: string, input: Record<string, unknown>): TaskList {
  if (tool === 'TaskCreate') {
    const id = String(list.items.length + 1)
    return { items: [...list.items, { id, subject: String(input.subject ?? input.description ?? `Task ${id}`), status: 'pending', ...(typeof input.activeForm === 'string' ? { active: input.activeForm } : {}) }] }
  }
  if (tool === 'TaskUpdate') {
    const id = String(input.taskId ?? input.id ?? '')
    const meta = input.metadata && typeof input.metadata === 'object' ? (input.metadata as Record<string, unknown>) : {}
    const p = parseProgress(meta.progress)
    return { items: list.items.map((t) => {
      if (t.id !== id) return t
      const status = st(input.status, t.status)
      const next = { ...t, status, subject: typeof input.subject === 'string' ? input.subject : t.subject, ...(p ? { step: p.step, ratio: p.ratio } : {}) }
      return status === 'completed' ? { ...next, ratio: 1 } : next
    }) }
  }
  if (tool === 'TodoWrite' && Array.isArray(input.todos)) {
    return { items: (input.todos as Array<Record<string, unknown>>).map((t, i) => ({ id: String(i + 1), subject: String(t.content ?? ''), status: st(t.status, 'pending'), ...(typeof t.activeForm === 'string' ? { active: t.activeForm } : {}) })) }
  }
  return list
}

export function progress(list: TaskList): { done: number; total: number; current: string } {
  const done = list.items.filter((t) => t.status === 'completed').length
  const cur = list.items.find((t) => t.status === 'in_progress') ?? list.items.find((t) => t.status === 'pending')
  return { done, total: list.items.length, current: cur ? (cur.status === 'in_progress' && cur.active ? cur.active : cur.subject) : '' }
}
