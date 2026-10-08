import { TOUCH_COLOR } from '../atoms/colors.ts'
import type { Kit } from '../kit.ts'
export const Legend = (E: Kit) => E.Box({ gap: 2, children: [
  E.Text({ color: TOUCH_COLOR.read, children: '● Claude read' }), E.Text({ color: TOUCH_COLOR.edited, children: '● Claude edited' }), E.Text({ color: TOUCH_COLOR.uncommitted, children: '● Not committed' }),
] })
