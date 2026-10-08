import { Bar } from '../atoms/Bar.ts'
import type { Kit } from '../kit.ts'
import { progress, type TaskList } from '../../models/tasks.ts'

export type BandModel = { title: string; done: number; total: number; pct: number; current: string }
export function bandModel(list: TaskList, title: string | null): BandModel | null {
  const p = progress(list)
  return p.total ? { title: title ?? (p.current || 'Tasks'), done: p.done, total: p.total, pct: Math.round((p.done / p.total) * 100), current: p.current } : null
}
export function ProgressBand(E: Kit, m: BandModel, columns: number) {
  return E.Box({ gap: 1, children: [
    E.Text({ color: '#a371f7', children: '●' }), E.Text({ bold: true, children: m.title }), E.Text({ color: '#a371f7', children: `Tasks ${m.done}/${m.total}` }),
    Bar(E, m.done / m.total, Math.max(10, Math.min(30, columns - m.title.length - 24)), '#a371f7'), E.Text({ dimColor: true, children: `${m.pct}%` }),
    ...(m.current ? [E.Text({ dimColor: true, children: `· ${m.current}` })] : []),
  ] })
}
