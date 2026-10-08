import { Chip } from '../atoms/Chip.ts'
import { TOUCH_COLOR } from '../atoms/colors.ts'
import type { Kit } from '../kit.ts'

export type FileRowData = { name: string; dir: string; kind: 'file' | 'dir' | 'other'; size?: string; touched?: 'read' | 'edited'; uncommitted?: boolean; depth: number; expanded?: boolean }

export function FileRow(E: Kit, f: FileRowData, onPress?: () => void) {
  const icon = f.kind === 'dir' ? (f.expanded ? '▾ ▤' : '▸ ▤') : '  ·'
  const chips = [
    f.touched ? Chip(E, f.touched === 'read' ? 'Reading' : 'Edited', TOUCH_COLOR[f.touched]) : null,
    f.uncommitted ? E.Text({ color: TOUCH_COLOR.uncommitted, children: '●' }) : null,
    f.size ? E.Text({ dimColor: true, children: f.size }) : null,
  ].filter(Boolean)
  const row = E.Box({ justifyContent: 'space-between', children: [E.Text({ children: `${'  '.repeat(f.depth)}${icon} ${f.name}` }), E.Box({ gap: 1, children: chips })] })
  return onPress ? E.Button({ key: `file-${f.dir}/${f.name}`, plain: true, label: '', onPress, children: [row] }) : row
}
