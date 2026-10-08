import type { Kit } from '../kit.ts'
export function Bar(E: Kit, ratio: number, width: number, color: string) {
  const n = Math.max(0, Math.min(width, Math.round(ratio * width)))
  return E.Text({ children: [E.Text({ color, children: '━'.repeat(n) }), E.Text({ dimColor: true, children: '━'.repeat(width - n) })] })
}
