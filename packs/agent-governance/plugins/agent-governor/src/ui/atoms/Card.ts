import type { Kit } from '../kit.ts'

// A framed section: coloured round border, coloured title, dim figure on the right. Takes 4 columns.
export const Card = (E: Kit, title: string, right: string, color: string, children: unknown[]) =>
  E.Box({ borderStyle: 'round', borderColor: color, borderDimColor: true, paddingX: 1, flexDirection: 'column', children: [
    E.Box({ justifyContent: 'space-between', children: [E.Text({ bold: true, color, children: title }), E.Text({ dimColor: true, children: right })] }),
    ...children,
  ] })
