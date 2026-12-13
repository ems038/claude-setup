import type { Kit } from '../kit.ts'
import { mix, THEME } from './colors.ts'

export const barCells = (ratio: number, width: number) => Math.max(0, Math.min(width, Math.round((ratio || 0) * width)))

// Filled part fades from `color` to cyan; the track is a dark solid so the bar reads as one strip.
export function Bar(E: Kit, ratio: number, width: number, color: string) {
  const n = barCells(ratio, width)
  const fill = Array.from({ length: n }, (_, i) => E.Text({ color: mix(color, THEME.cyan, width > 1 ? i / (width - 1) : 0), children: '█' }))
  return E.Text({ children: [...fill, E.Text({ color: THEME.track, children: '█'.repeat(width - n) })] })
}
