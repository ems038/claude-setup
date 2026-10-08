export const SEP = '·'
const NAME = /^([a-z][a-z-]*)·([TP]\d+)$/

export function parseAgentName(label: string): { role: string; task: string } | null {
  const m = NAME.exec(label.trim())
  return m ? { role: m[1], task: m[2] } : null
}

export function formatAgentName(role: string, task: string): string {
  return `${role}${SEP}${task}`
}
