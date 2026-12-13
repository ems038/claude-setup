import type { Kit } from '../kit.ts'
export const StatCard = (E: Kit, label: string, value: string) =>
  E.Box({ borderStyle: 'round', borderDimColor: true, paddingX: 1, flexDirection: 'column', flexGrow: 1, children: [E.Text({ dimColor: true, children: label }), E.Text({ bold: true, children: value })] })
