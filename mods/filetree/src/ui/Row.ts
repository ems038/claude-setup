import type { GitCode } from '../git.ts'
import type { Mark, Row as RowData } from '../model.ts'

export type Kit = Record<string, (props: Record<string, unknown>) => unknown>

export const MARK_COLOR: Record<Mark, string> = { read: '#b392f0', edited: '#ffab70', created: '#85e89d', committed: '#79b8ff' }
export const DIRTY = '#e3b341'
export const DELETED = '#f97583'
const GIT_WIDTH = 3

// A Text child with a control character (an escape byte) fails the whole tree: show `?` instead.
export const clean = (s: string) => s.replace(/[\u0000-\u001f\u007f-\u009f]/g, '?')

// shortcut: counts code points, so wide (CJK) characters take one column here; measure display width if that bites.
export function fit(s: string, width: number): string {
  const cp = [...clean(s)]
  if (cp.length <= width) return cp.join('')
  return width <= 0 ? '' : `${cp.slice(0, width - 1).join('')}…`
}

export function gitCell(g?: GitCode): { text: string; color?: string; dimColor?: boolean } {
  if (!g) return { text: '   ' }
  // Letters only (WCAG 1.4.1): the colour repeats the letter, `●` stays Claude's.
  if (g === '?') return { text: '  ?', dimColor: true }
  return { text: `  ${g}`, color: g === 'D' ? DELETED : DIRTY }
}

// One line: indent, arrow, name (in its mark colour), a dot for a folder's rollup; git column right-aligned.
// `focus`: the row a diff was opened from, so the focus ring lands on it again after Back.
export function Row(E: Kit, r: RowData, width: number, git: boolean, onPress: () => void, focus = false) {
  const room = git ? width - GIT_WIDTH - 1 : width
  const arrow = r.kind === 'dir' ? (r.open ? '▾ ' : '▸ ') : '  '
  const dot = r.kind === 'dir' && r.mark ? ' ●' : ''
  const indent = ' '.repeat(Math.max(0, Math.min(2 * r.depth, room - arrow.length - dot.length - 2)))
  const color = r.kind === 'file' && r.mark ? MARK_COLOR[r.mark] : undefined
  const name = fit(r.name, room - indent.length - arrow.length - dot.length)
  const cell = gitCell(r.git)
  // A Button holds only strings and Text: the git column is aligned by padding, not by a Box.
  const pad = ' '.repeat(Math.max(0, room - indent.length - arrow.length - [...name].length - dot.length) + 1)
  return E.Button({ key: `row:${r.path}`, plain: true, label: '', onPress, ...(focus && { autoFocus: true }), children: [
    E.Text({ dimColor: true, children: indent + arrow }),
    E.Text({ ...(color && { color }), children: name }),
    ...(dot && r.mark ? [E.Text({ color: MARK_COLOR[r.mark], children: dot })] : []),
    ...(git ? [E.Text({ children: pad }), E.Text({ ...(cell.color && { color: cell.color }), ...(cell.dimColor && { dimColor: true }), children: cell.text })] : []),
  ] })
}
