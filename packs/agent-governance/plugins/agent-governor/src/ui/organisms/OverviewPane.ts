import { Bar } from '../atoms/Bar.ts'
import { Card } from '../atoms/Card.ts'
import { LEVEL_COLOR, THEME, TOUCH_COLOR } from '../atoms/colors.ts'
import { Sprite } from '../atoms/Sprite.ts'
import type { Kit, Surface } from '../kit.ts'
import type { AgentsModel } from '../../models/agents.ts'
import type { FilesModel } from '../../models/files.ts'
import type { BandModel } from './ProgressBand.ts'

// Always-on right pane: three framed cards (agents, progress, files), each in its own colour.
export function OverviewPane(E: Kit, a: AgentsModel, band: BandModel | null, f: FilesModel, columns: number, surface: Surface) {
  const inner = columns - 4 // card border + padding
  const w = Math.max(8, Math.min(24, inner - 8)) // beside the sprite
  const agents = a.running.length
    ? a.running.map((c) => E.Box({ key: c.name, gap: 1, children: [Sprite(E, c.role, surface, `ov-${c.name}`), E.Box({ flexDirection: 'column', flexGrow: 1, children: [
        E.Text({ children: [E.Text({ bold: true, children: c.name }), E.Text({ dimColor: true, children: ` ${c.status}` })] }),
        E.Text({ children: [E.Text({ color: LEVEL_COLOR[c.level], children: c.points }), E.Text({ dimColor: true, children: ` · ${c.tokens}` })] }),
        Bar(E, c.ratio, w, c.weightColor)] })] }))
    : [E.Text({ dimColor: true, children: 'no agent running' })]
  const progress = band
    ? [E.Text({ children: [E.Text({ bold: true, children: band.title }), E.Text({ dimColor: true, children: `  ${band.done}/${band.total} · ${band.pct}%` })] }), Bar(E, band.done / band.total, Math.max(8, Math.min(32, inner)), THEME.purple),
       ...(band.current ? [E.Text({ dimColor: true, children: `▸ ${band.current}` })] : [])]
    : a.planned.length || a.finished.length
      ? [E.Text({ children: `${a.title}: ${a.finished.length} done · ${a.running.length} running · ${a.planned.length} planned` })]
      : [E.Text({ dimColor: true, children: 'no task list' })]
  const now = f.current ? `${f.current.verb} ${f.current.file}` : 'idle'
  return E.Box({ flexDirection: 'column', children: [
    Card(E, 'AGENTS', `${a.cards.tokens} · ${a.cards.cost}`, THEME.blue, agents),
    Card(E, 'PROGRESS', a.cards.points !== '—' ? `SP ${a.cards.points}` : '', THEME.purple, progress),
    Card(E, 'FILES', f.branch, THEME.cyan, [
      E.Text({ color: TOUCH_COLOR.read, children: `● ${now}` }),
      E.Text({ dimColor: true, children: `${f.touched.length} touched · ${f.gitSummary}` })]),
  ] })
}
