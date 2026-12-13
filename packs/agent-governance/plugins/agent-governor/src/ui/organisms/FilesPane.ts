import type { Kit } from '../kit.ts'
import { FileRow } from '../molecules/FileRow.ts'
import { Legend } from '../molecules/Legend.ts'
import type { FilesModel } from '../../models/files.ts'

export type FilesActions = { refresh(): void; collapseAll(): void; toggleSizes(): void; up(): void; home(): void; toggleHidden(): void; find(text: string): void; openDir(path: string): void }

export function FilesPane(E: Kit, m: FilesModel, a: FilesActions) {
  const btn = (key: string, label: string, onPress: () => void) => E.Button({ key, label, onPress })
  const now = m.current
    ? [E.Text({ color: '#b392f0', bold: true, children: 'RIGHT NOW' }), E.Text({ bold: true, children: `Claude is ${m.current.verb} ${m.current.file}` }), E.Text({ dimColor: true, children: m.current.dir ? `in ${m.current.dir}` : 'in project root' })]
    : [E.Text({ dimColor: true, children: 'Claude has not touched a file yet' })]
  return E.Box({ flexDirection: 'column', gap: 1, children: [
    E.Box({ borderStyle: 'round', borderColor: '#b392f0', borderDimColor: true, paddingX: 1, flexDirection: 'column', children: [...now,
      E.Box({ justifyContent: 'space-between', children: [E.Text({ bold: true, children: `⎇ ${m.branch}` }), E.Text({ dimColor: true, children: m.gitSummary })] }), Legend(E)] }),
    E.Input({ key: 'find', placeholder: 'Find a file', value: m.filter, onInput: (v: string) => a.find(v) }),
    E.Box({ gap: 1, flexWrap: 'wrap', children: [btn('refresh', 'Refresh', a.refresh), btn('collapse', 'Collapse all', a.collapseAll), btn('sizes', 'Show sizes', a.toggleSizes),
      btn('up', 'Up a folder', a.up), btn('home', 'Back to project', a.home), btn('hidden', 'Hide hidden files', a.toggleHidden)] }),
    E.Box({ borderStyle: 'round', borderDimColor: true, paddingX: 1, flexDirection: 'column', children: [
      E.Box({ justifyContent: 'space-between', children: [E.Text({ dimColor: true, bold: true, children: 'CLAUDE TOUCHED' }), E.Text({ dimColor: true, children: `${m.touched.length} FILE${m.touched.length === 1 ? '' : 'S'}` })] }),
      ...m.touched.map((f) => FileRow(E, f))] }),
    E.Box({ justifyContent: 'space-between', children: [E.Text({ dimColor: true, bold: true, children: 'ALL FILES' }), E.Text({ dimColor: true, bold: true, children: m.project.toUpperCase() })] }),
    ...m.rows.map((f) => FileRow(E, f, f.kind === 'dir' ? () => a.openDir(f.dir ? `${f.dir}/${f.name}` : f.name) : undefined)),
  ] })
}
