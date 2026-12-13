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
const hex = (role: string) => `#${(ROLE_COLORS[role] ?? ROLE_COLORS.workflow).toString(16).padStart(6, '0')}`

// The pixel robot on a 12x12 grid: [x, y, w, h, fill]; fill absent = the role colour.
type Rect = [number, number, number, number, string?]
export const SPRITE_PX = 12
const ROBOT: Rect[] = [
  [5, 0, 2, 1, '#e3c379'], [3, 1, 6, 1], [2, 2, 8, 4], [3, 3, 2, 2, '#161b22'], [7, 3, 2, 2, '#161b22'],
  [4, 3, 1, 1, '#ffffff'], [8, 3, 1, 1, '#ffffff'], [1, 6, 10, 3], [4, 7, 4, 1, '#161b22'], [2, 9, 2, 3], [8, 9, 2, 3],
]

// Desktop: the robot as SVG, body in the role colour.
export function spriteSvg(role: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12" shape-rendering="crispEdges">` +
    ROBOT.map(([x, y, w, h, fill]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill ?? hex(role)}"/>`).join('') + `</svg>`
}

// Terminals with a graphics protocol (Ghostty, kitty): the same robot as real pixels.
export function spritePixels(role: string): Uint8Array {
  const out = new Uint8Array(SPRITE_PX * SPRITE_PX * 4)
  for (const [x, y, w, h, fill] of ROBOT) {
    const c = parseInt((fill ?? hex(role)).slice(1), 16)
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) out.set([c >> 16, (c >> 8) & 255, c & 255, 255], (j * SPRITE_PX + i) * 4)
  }
  return out
}

export function Sprite(E: Kit, role: string, surface: Surface, key: string) {
  if (surface === 'terminal-pixels' && E.Image) return E.Image({ key, columns: 6, rows: 3, alt: ' ', source: { rgba: spritePixels(role).toBase64(), width: SPRITE_PX, height: SPRITE_PX } })
  if (surface.startsWith('terminal') && E.Raster) return E.Raster({ key, columns: 4, rows: 2, cells: spriteCells(role) })
  if (E.Svg) return E.Svg({ source: spriteSvg(role), alt: role, width: 28, height: 28 })
  return E.Text({ color: hex(role), children: '◆' })
}
