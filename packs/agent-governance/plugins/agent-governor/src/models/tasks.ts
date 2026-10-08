export type TaskItem = { id: string; subject: string; status: 'pending' | 'in_progress' | 'completed'; active?: string }
export type TaskList = { items: TaskItem[] }
export const emptyTasks = (): TaskList => ({ items: [] })
const STATUS = new Set(['pending', 'in_progress', 'completed'])
const st = (v: unknown, d: TaskItem['status']) => (STATUS.has(String(v)) ? (v as TaskItem['status']) : d)

export function taskReducer(list: TaskList, tool: string, input: Record<string, unknown>): TaskList {
  if (tool === 'TaskCreate') {
    const id = String(list.items.length + 1)
    return { items: [...list.items, { id, subject: String(input.subject ?? input.description ?? `Task ${id}`), status: 'pending', ...(typeof input.activeForm === 'string' ? { active: input.activeForm } : {}) }] }
  }
  if (tool === 'TaskUpdate') {
    const id = String(input.taskId ?? input.id ?? '')
    return { items: list.items.map((t) => (t.id === id ? { ...t, status: st(input.status, t.status), subject: typeof input.subject === 'string' ? input.subject : t.subject } : t)) }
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
