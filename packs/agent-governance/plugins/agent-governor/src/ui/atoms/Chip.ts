import type { Kit } from '../kit.ts'
export const Chip = (E: Kit, label: string, color: string) => E.Text({ color, inverse: true, children: ` ${label} ` })
