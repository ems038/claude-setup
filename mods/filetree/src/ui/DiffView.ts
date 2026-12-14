import type { Mark } from '../model.ts'
import { clean, fit, type Kit, MARK_COLOR } from './Row.ts'

export type DiffData = { path: string; source: string; format?: 'diff'; note?: string; mark?: Mark }

const BACK = '‹ Back to files'

// A tracked file's diff against HEAD, or the first lines of a new/untracked file; Back at top and bottom.
export function DiffView(E: Kit, d: DiffData, width: number, back: () => void) {
  return E.Box({ flexDirection: 'column', children: [
    E.Box({ gap: 1, children: [
      E.Button({ key: 'back', label: BACK, hotkey: 'b', onPress: back }),
      E.Text({ bold: true, ...(d.mark && { color: MARK_COLOR[d.mark] }), children: fit(d.path, Math.max(1, width - BACK.length - 4)) }),
    ] }),
    ...(d.note ? [E.Text({ dimColor: true, children: d.note })] : []),
    ...(d.source ? [E.Code({ source: d.source, ...(d.format && { format: d.format }), path: clean(d.path) })] : []),
    E.Button({ key: 'back-end', label: BACK, hotkey: 'b', onPress: back }),
  ] })
}
