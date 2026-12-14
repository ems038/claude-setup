import { describe, expect, test } from 'claude-code/testing'
import type { Row as RowData } from '../src/model.ts'
import { DiffView } from '../src/ui/DiffView.ts'
import { Legend, legendItems } from '../src/ui/Legend.ts'
import { fit, type Kit, Row } from '../src/ui/Row.ts'
import { headerParts, TreePane, type TreeView } from '../src/ui/TreePane.ts'

type Node = { type: string; props: Record<string, unknown> }
const E = new Proxy({}, { get: (_t, type: string) => (props: Record<string, unknown>) => ({ type, props }) }) as Kit
const kids = (n: Node): Node[] => [n.props.children].flat().filter((c): c is Node => !!c && typeof c === 'object')
const text = (n: Node): string => (n.type === 'Text' ? String(n.props.children) : kids(n).map(text).join(''))
const all = (n: Node, type: string): Node[] => [...(n.type === type ? [n] : []), ...kids(n).flatMap((c) => all(c, type))]
// A row is a Button of Text runs, padded so the 3-column git cell ends at `width`.
const sides = (row: Node, width = 40, git = true) => {
  const texts = kids(row)
  const line = text(row)
  const rightNode = git ? texts.at(-1) : undefined
  return { line, texts, rightNode, right: rightNode && text(rightNode), left: git ? [...line].slice(0, width - 4).join('').trimEnd() : line }
}
const noop = () => {}

const file = (over: Partial<RowData>): RowData => ({ path: 'src/model.ts', name: 'model.ts', depth: 1, kind: 'file', ...over })

describe('row', () => {
  test('file row: indent, name in mark colour, git letter right', () => {
    const r = sides(Row(E, file({ mark: 'edited', git: 'M' }), 40, true, noop) as Node)
    expect(r.left).toBe('    model.ts')
    expect(r.right).toBe('  M')
    expect(r.texts.find((t) => t.props.children === 'model.ts')?.props.color).toBe('#ffab70')
    expect(r.rightNode?.props.color).toBe('#e3b341')
  })

  test('folder row: arrow, one dot in the rollup colour, empty git column', () => {
    const r = sides(Row(E, { path: 'src', name: 'src', depth: 0, kind: 'dir', open: true, mark: 'read' }, 40, true, noop) as Node)
    expect(r.left).toBe('▾ src ●')
    expect(r.right).toBe('   ')
    expect(r.texts.find((t) => t.props.children === ' ●')?.props.color).toBe('#b392f0')
    expect(sides(Row(E, { path: 'd', name: 'd', depth: 0, kind: 'dir' }, 40, true, noop) as Node).left).toBe('▸ d')
  })

  test('untracked and deleted markers', () => {
    const u = sides(Row(E, file({ git: '?' }), 40, true, noop) as Node)
    expect(u.right).toBe('  ?')
    expect(u.rightNode?.props.dimColor).toBe(true)
    const d = sides(Row(E, file({ git: 'D' }), 40, true, noop) as Node)
    expect(d.right).toBe('  D')
    expect(d.rightNode?.props.color).toBe('#f97583')
  })

  test('created and committed colours', () => {
    const c = sides(Row(E, file({ mark: 'created' }), 40, true, noop) as Node)
    expect(c.texts.find((t) => t.props.children === 'model.ts')?.props.color).toBe('#85e89d')
    const m = sides(Row(E, file({ mark: 'committed' }), 40, true, noop) as Node)
    expect(m.texts.find((t) => t.props.children === 'model.ts')?.props.color).toBe('#79b8ff')
  })

  test('narrow pane: long names truncate with …, right column keeps its width (review focus 5)', () => {
    for (const width of [24, 30, 80]) {
      const long = file({ name: 'a-very-long-file-name-that-will-never-fit-in-a-narrow-pane.ts', depth: 3, git: 'M' })
      const r = sides(Row(E, long, width, true, noop) as Node, width)
      expect([...r.line].length).toBe(width)
      expect(r.right).toBe('  M')
      if (width < 70) expect(r.left.endsWith('…')).toBe(true)
    }
    const deep = sides(Row(E, file({ depth: 40 }), 20, true, noop) as Node, 20)
    expect([...deep.line].length).toBe(20)
    expect(sides(Row(E, file({ name: 'ü.ts', depth: 0 }), 40, true, noop) as Node).line.length).toBe(40)
  })

  test('spaces, unicode and a leading dash are shown as is (review focus 3)', () => {
    for (const name of ['a b.ts', 'ünïcödé.ts', '-lead.ts']) expect(sides(Row(E, file({ name, depth: 0 }), 40, true, noop) as Node).left).toBe(`  ${name}`)
  })

  test('no git repo: no git column (review focus 4)', () => {
    const r = sides(Row(E, file({ depth: 0 }), 40, false, noop) as Node, 40, false)
    expect(r.line).toBe('  model.ts')
  })

  test('a Button holds only strings and Text, never a Box (engine rule)', () => {
    const rows: RowData[] = [
      { path: 'src', name: 'src', depth: 0, kind: 'dir', open: true, mark: 'edited' },
      file({ mark: 'read', git: 'M' }), file({ path: 'n', name: 'n', git: '?' }), file({ path: 'p', name: 'p' }),
    ]
    for (const git of [true, false]) {
      const pane = TreePane(E, view({ rows, isRepo: git, more: 3 }), actions) as Node
      for (const b of all(pane, 'Button')) {
        const children = [b.props.children].flat().filter((c) => c != null)
        expect(children.every((c) => typeof c === 'string' || (c as Node).type === 'Text')).toBe(true)
      }
    }
  })

  test('the row is a plain button that presses through', () => {
    let pressed = 0
    const b = Row(E, file({}), 40, true, () => { pressed += 1 }) as Node
    expect(b.type).toBe('Button')
    expect(b.props.plain).toBe(true)
    ;(b.props.onPress as () => void)()
    expect(pressed).toBe(1)
  })

  test('fit truncates by code points', () => {
    expect(fit('abcdef', 4)).toBe('abc…')
    expect(fit('abc', 4)).toBe('abc')
    expect(fit('üüüüü', 3)).toBe('üü…')
    expect(fit('abc', 0)).toBe('')
  })
})

describe('legend', () => {
  test('one line with every mark and git marker at 80 columns; git markers are letters, ● is Claude\'s only (WCAG 1.4.1)', () => {
    const l = Legend(E, 80, true) as Node
    expect(text(l)).toBe('● read ● edited ● created ● committed  M changed  ? untracked')
    expect(all(l, 'Box').length).toBe(1)
    expect(legendItems(80, true).reduce((n, i) => n + i.width, 0)).toBeLessThanOrEqual(80)
  })

  test('narrow width drops items so it stays one line; no git hides git markers', () => {
    const narrow = legendItems(40, true)
    expect(narrow.reduce((n, i) => n + i.width, 0)).toBeLessThanOrEqual(40)
    expect(narrow.map((i) => i.label)).toContain('read')
    expect(legendItems(80, false).map((i) => i.label)).toEqual(['read', 'edited', 'created', 'committed'])
  })
})

const view = (over: Partial<TreeView> = {}): TreeView => ({
  branch: 'main', isRepo: true, project: 'proj', counts: { read: 1, edited: 0, created: 2, committed: 0, changed: 3 },
  rows: [file({ depth: 0, name: 'a.ts', path: 'a.ts' })], more: 0, filter: '', changedOnly: false, width: 80, ...over,
})
const actions = { press: noop, find: noop, toggleChanged: noop, collapse: noop }

describe('tree pane', () => {
  test('header line: branch left, non-zero counts right', () => {
    const p = TreePane(E, view(), actions) as Node
    const header = kids(p)[0]
    expect(text(kids(header)[0])).toBe('⎇ main')
    expect(text(kids(header)[1])).toBe('1 read · 2 created · 3 changed')
    expect(all(header, 'Text').find((t) => t.props.children === '2 created')?.props.color).toBe('#85e89d')
    expect(all(header, 'Text').find((t) => t.props.children === '3 changed')?.props.color).toBe('#e3b341')
  })

  test('all counts at 40 columns stay on one line: changed goes first, then the smallest counts; the branch keeps 12', () => {
    const v = view({ width: 40, branch: 'feat/a-long-branch', counts: { read: 12, edited: 3, created: 2, committed: 1, changed: 5 } })
    const header = kids(TreePane(E, v, actions) as Node)[0]
    expect([...text(header)].length).toBeLessThanOrEqual(40)
    expect(text(kids(header)[1])).toBe('12 read · 3 edited')
    expect([...text(kids(header)[0])].length).toBeGreaterThanOrEqual(12)
    expect(headerParts(view({ width: 80, counts: { read: 1, edited: 1, created: 1, committed: 1, changed: 9 } })).map((p) => p.text))
      .toEqual(['1 read', '1 edited', '1 created', '1 committed', '9 changed'])
    expect(headerParts(view({ width: 60, counts: { read: 1, edited: 1, created: 1, committed: 1, changed: 9 } })).map((p) => p.text))
      .toEqual(['1 read', '1 edited', '1 created', '1 committed'])
  })

  test('a failed call shows one line above the rows; Loading… until the first refresh', () => {
    const p = TreePane(E, view({ error: 'git status failed: fatal: bad object HEAD' }), actions) as Node
    const lines = kids(p).map(text)
    const i = lines.indexOf('! git status failed: fatal: bad object HEAD')
    expect(i).toBeGreaterThan(0)
    expect(i).toBeLessThan(lines.findIndex((l) => l.startsWith('  a.ts')))
    const narrow = kids(TreePane(E, view({ width: 20, error: 'git status failed: fatal: a very long reason' }), actions) as Node).map(text)
    expect(narrow.find((l) => l.startsWith('! '))?.length).toBe(20)
    const loading = TreePane(E, view({ rows: [], loading: true }), actions) as Node
    const note = all(loading, 'Text').find((t) => t.props.children === 'Loading…')
    expect(note?.props.dimColor).toBe(true)
    expect(text(loading)).not.toContain('No files')
    expect(text(TreePane(E, view(), actions) as Node)).not.toContain('Loading…')
  })

  test('the row a diff was opened from takes the focus on return', () => {
    const rows = [file({ path: 'a.ts', name: 'a.ts' }), file({ path: 'b.ts', name: 'b.ts' })]
    const buttons = all(TreePane(E, view({ rows, focus: 'b.ts' }), actions) as Node, 'Button')
    expect(buttons.filter((b) => b.props.autoFocus).map((b) => b.props.key)).toEqual(['row:b.ts'])
    expect(all(TreePane(E, view({ rows }), actions) as Node, 'Button').some((b) => b.props.autoFocus)).toBe(false)
  })

  test('no repo header and nothing-touched note', () => {
    const p = TreePane(E, view({ isRepo: false, counts: { read: 0, edited: 0, created: 0, committed: 0, changed: 0 } }), actions) as Node
    const header = kids(p)[0]
    expect(text(kids(header)[0])).toBe('proj · no git')
    expect(text(kids(header)[1])).toBe('nothing touched yet')
  })

  test('narrow header truncates the branch', () => {
    const p = TreePane(E, view({ branch: 'feat/a-really-long-branch-name-for-testing', width: 40 }), actions) as Node
    const header = kids(p)[0]
    expect([...text(header)].length).toBeLessThanOrEqual(40)
    expect(text(kids(header)[0]).endsWith('…')).toBe(true)
  })

  test('toolbar, rows, cap line and empty states', () => {
    const p = TreePane(E, view({ more: 50 }), actions) as Node
    expect(all(p, 'Input')[0].props.placeholder).toBe('Find a file')
    expect(all(p, 'Button').map((b) => b.props.key)).toEqual(['changed', 'collapse', 'row:a.ts'])
    expect(text(p)).toContain('… 50 more')
    expect(text(TreePane(E, view({ rows: [], filter: 'zz' }), actions) as Node)).toContain('No file matches “zz”')
    expect(text(TreePane(E, view({ rows: [], changedOnly: true }), actions) as Node)).toContain('Nothing changed yet')
  })

  test('the find field submits and types into the filter', () => {
    const found: string[] = []
    const input = all(TreePane(E, view(), { ...actions, find: (t) => found.push(t) }) as Node, 'Input')[0]
    ;(input.props.onSubmit as (v: string) => void)('ab')
    ;(input.props.onInput as (v: string) => void)('abc')
    expect(found).toEqual(['ab', 'abc'])
  })

  test('every element keeps the engine rules (2.1.332 validators)', () => {
    const BUTTON = ['key', 'label', 'hotkey', 'action', 'plain', 'dimColor', 'variant', 'role', 'autoFocus', 'onPress', 'children']
    const INPUT = ['key', 'label', 'placeholder', 'value', 'submitLabel', 'rows', 'autoFocus', 'onInput', 'onSubmit']
    const CODE = ['source', 'language', 'path', 'startLine', 'format', 'wrap']
    const CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/
    const rows: RowData[] = [{ path: 'd', name: 'd\x1b[2J', depth: 0, kind: 'dir', open: true, mark: 'read' }, file({ name: 'a\tb\nc', git: 'M' }), file({ path: 'u', name: 'u', git: '?' })]
    const trees = [
      TreePane(E, view({ rows, more: 2, filter: 'x\x1b' }), actions), TreePane(E, view({ rows, isRepo: false, width: 30 }), actions),
      TreePane(E, view({ rows: [], branch: 'b\x1bx' }), actions),
      DiffView(E, { path: 'p\x1b.ts', source: '@@ -1 +1 @@\n-a\n+b', format: 'diff', note: 'n' }, 60, noop), DiffView(E, { path: 'q.ts', source: 'x' }, 60, noop),
    ] as Node[]
    for (const t of trees) {
      for (const b of all(t, 'Button')) {
        expect(Object.keys(b.props).every((k) => BUTTON.includes(k))).toBe(true)
        expect([typeof b.props.key, typeof b.props.label, typeof b.props.onPress]).toEqual(['string', 'string', 'function'])
        expect([b.props.children].flat().filter((c) => c != null).every((c) => typeof c === 'string' || (c as Node).type === 'Text')).toBe(true)
      }
      for (const i of all(t, 'Input')) {
        expect(Object.keys(i.props).every((k) => INPUT.includes(k))).toBe(true)
        expect([typeof i.props.key, typeof i.props.onSubmit]).toEqual(['string', 'function'])
      }
      for (const c of all(t, 'Code')) {
        expect(Object.keys(c.props).every((k) => CODE.includes(k))).toBe(true)
        expect(CONTROL.test(String(c.props.source)) || CONTROL.test(String(c.props.path))).toBe(false)
      }
      for (const x of all(t, 'Text')) {
        expect(typeof x.props.children).toBe('string')
        expect(CONTROL.test(x.props.children as string)).toBe(false)
      }
    }
  })
})

describe('diff view', () => {
  test('tracked diff uses Code with diff format; two back buttons', () => {
    let back = 0
    const d = DiffView(E, { path: 'src/a b.ts', source: '@@ -1 +1 @@\n-a\n+b' , format: 'diff' }, 80, () => { back += 1 }) as Node
    const code = all(d, 'Code')[0]
    expect(code.props).toEqual({ source: '@@ -1 +1 @@\n-a\n+b', format: 'diff', path: 'src/a b.ts' })
    const buttons = all(d, 'Button')
    expect(buttons.map((b) => b.props.key)).toEqual(['back', 'back-end'])
    expect(buttons.map((b) => b.props.label)).toEqual(['‹ Back to files', '‹ Back to files'])
    expect(buttons.map((b) => b.props.hotkey)).toEqual(['b', 'b']) // a hotkey is one digit or lowercase letter
    for (const b of buttons) (b.props.onPress as () => void)()
    expect(back).toBe(2)
  })

  test('plain file: Code without format, note shown; empty source draws no Code', () => {
    const d = DiffView(E, { path: 'new.ts', source: 'x', note: 'new file · first 200 lines' }, 80, noop) as Node
    expect(all(d, 'Code')[0].props).toEqual({ source: 'x', path: 'new.ts' })
    expect(text(d)).toContain('new file · first 200 lines')
    expect(all(DiffView(E, { path: 'e.ts', source: '', note: 'empty file' }, 80, noop) as Node, 'Code').length).toBe(0)
  })
})
