import { Bar } from '../atoms/Bar.ts'
import { LEVEL_COLOR } from '../atoms/colors.ts'
import { Sprite } from '../atoms/Sprite.ts'
import type { Kit, Surface } from '../kit.ts'

export type AgentCard = {
  name: string; title: string; role: string; weight: string; weightColor: string; model: string; effort: string
  steps: string; points: string; level: 'ok' | 'warn' | 'alert'; ctx: string; tokens: string; cost: string; elapsed: string; ratio: number
  status: 'running' | 'paused' | 'stopped' | 'done'
}
const MARK = { running: ['●', 'green'], paused: ['⏸', 'yellow'], stopped: ['✕', 'red'], done: ['✓', 'green'] } as const

export function AgentRow(E: Kit, a: AgentCard, columns: number, surface: Surface) {
  const [glyph, glyphColor] = MARK[a.status]
  return E.Box({
    key: a.name, flexDirection: 'row', gap: 1, marginBottom: 1,
    children: [
      E.Box({ children: [Sprite(E, a.role, surface, `sprite-${a.name}`)] }),
      E.Box({ flexDirection: 'column', flexGrow: 1, children: [
        E.Box({ justifyContent: 'space-between', children: [E.Text({ bold: true, children: a.title }), E.Text({ color: glyphColor, children: glyph })] }),
        E.Text({ children: [E.Text({ color: a.weightColor, children: a.weight }), E.Text({ dimColor: true, children: ` ${a.name} · ${a.model} · ${a.effort}` })] }),
        E.Box({ justifyContent: 'space-between', children: [E.Text({ children: a.steps }), E.Text({ color: LEVEL_COLOR[a.level], children: a.points })] }),
        E.Text({ dimColor: true, children: `ctx ${a.ctx} · ${a.tokens} ${a.cost} ${a.elapsed}` }),
        Bar(E, a.ratio, Math.max(10, columns - 8), a.weightColor),
      ] }),
    ],
  })
}
