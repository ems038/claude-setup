export const SEP = '·'
const NAME = /^([a-z][a-z-]*)·([TP]\d+)$/

export function parseAgentName(label: string): { role: string; task: string } | null {
  const m = NAME.exec(label.trim())
  return m ? { role: m[1], task: m[2] } : null
}

export function formatAgentName(role: string, task: string): string {
  return `${role}${SEP}${task}`
}

const slug = (text: string, words: number) =>
  text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).slice(0, words).join('-').slice(0, 32).replace(/-+$/, '')

/** Name and context for every spawn: managed `<role>·T|P<n>`, any other `<role>·<task>`, or one derived from type and description. */
export function agentIdentity(description: string, subagentType: string): { role: string; task: string; title: string; managed: boolean } {
  const managed = parseAgentName(description)
  if (managed) return { ...managed, title: description.trim(), managed: true }
  const [head, ...rest] = description.trim().split(SEP)
  const named = rest.length > 0 && /^[a-z][a-z-]*$/.test(head) && slug(rest.join(SEP), 6)
  if (named) return { role: head, task: named, title: description.trim(), managed: false }
  const role = slug(subagentType.split(':').pop() ?? '', 4) || 'agent'
  return { role, task: slug(description, 4) || 'task', title: description.trim() || role, managed: false }
}
