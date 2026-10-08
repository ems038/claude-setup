import type { Kit, Surface } from '../kit.ts'
export const ROLE_COLORS: Record<string, number> = {
  planner: 0x9b7bd4, explorer: 0x8a8f98, mechanic: 0x6e7681, implementer: 0x3fb950, 'spec-reviewer': 0x58a6ff, fixer: 0xd29922,
  simplifier: 0x56d4dd, 'code-reviewer': 0x1f6feb, 'security-reviewer': 0xf85149, 'test-analyst': 0xa371f7, 'failure-hunter': 0xdb6d28,
  designer: 0xf778ba, 'motion-designer': 0xff9bce, 'design-reviewer': 0xbf4b8a, workflow: 0x8a8f98,
}
const DEF = 0x01000000, EYE = 0x161b22
const MAP = ['.##.', '#oo#', '####', '#..#'] // 4x4 px, two px rows per cell via '▀'
export function spriteCells(role: string): string {
  const body = ROLE_COLORS[role] ?? ROLE_COLORS.workflow
  const px = (c: string) => (c === '#' ? body : c === 'o' ? EYE : DEF)
  const w: number[] = []
  for (let r = 0; r < 4; r += 2) for (let c = 0; c < 4; c++) w.push(0x2580, px(MAP[r][c]), px(MAP[r + 1][c]))
  return new Uint8Array(Uint32Array.from(w).buffer).toBase64()
}
export function Sprite(E: Kit, role: string, surface: Surface, key: string) {
  if (surface === 'terminal' && E.Raster) return E.Raster({ key, columns: 4, rows: 2, cells: spriteCells(role) })
  return E.Text({ color: `#${(ROLE_COLORS[role] ?? ROLE_COLORS.workflow).toString(16).padStart(6, '0')}`, children: '◆' })
}
