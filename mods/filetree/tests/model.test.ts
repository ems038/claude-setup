import { describe, expect, test } from 'claude-code/testing'
import { buildRows, capRows, clipSource, counts, diffHunks, emptyState, markOf, markTool, previewRefusal, relPath, setFiles, toggle } from '../src/model.ts'

const FILES = ['README.md', 'src/a.ts', 'src/ui/b.ts', 'docs/x.md', 'src/ui/c.ts']
const fresh = () => { const st = emptyState(); setFiles(st, FILES); return st }
const brief = (st: ReturnType<typeof emptyState>, opts = {}) => buildRows(st, opts).map((r) => `${'  '.repeat(r.depth)}${r.kind === 'dir' ? (r.open ? '▾' : '▸') : '·'}${r.name}${r.mark ? `:${r.mark}` : ''}`)

describe('tree', () => {
  test('folders first, closed by default, nested on open', () => {
    const st = fresh()
    expect(brief(st)).toEqual(['▸docs', '▸src', '·README.md'])
    toggle(st, 'src')
    toggle(st, 'src/ui')
    expect(brief(st)).toEqual(['▸docs', '▾src', '  ▾ui', '    ·b.ts', '    ·c.ts', '  ·a.ts', '·README.md'])
    toggle(st, 'src')
    expect(brief(st)).toEqual(['▸docs', '▸src', '·README.md'])
  })

  test('rows carry path, depth, kind and git letter', () => {
    const st = fresh()
    st.git.set('src/a.ts', 'M')
    toggle(st, 'src')
    const a = buildRows(st, {}).find((r) => r.path === 'src/a.ts')
    expect(a).toEqual({ path: 'src/a.ts', name: 'a.ts', depth: 1, kind: 'file', git: 'M' })
  })

  test('a new file in a new folder shows ? once the folder opens', () => {
    const st = fresh()
    st.git.set('newdir/new.ts', '?')
    setFiles(st, [...FILES, 'newdir/new.ts'])
    toggle(st, 'newdir')
    expect(buildRows(st, {}).find((r) => r.path === 'newdir/new.ts')?.git).toBe('?')
  })

  test('names sort case-insensitively and numerically', () => {
    const st = emptyState()
    setFiles(st, ['b10.ts', 'B2.ts', 'a.ts'])
    expect(brief(st)).toEqual(['·a.ts', '·B2.ts', '·b10.ts'])
  })
})

describe('marks', () => {
  test('each tool gives its mark; Bash and unknown tools give none', () => {
    const st = fresh()
    markTool(st, 'Read', 'README.md', true)
    markTool(st, 'Edit', 'src/a.ts', true)
    markTool(st, 'Write', 'docs/x.md', true)
    markTool(st, 'Write', 'src/new.ts', false)
    markTool(st, 'NotebookRead', 'n1.ipynb', true)
    markTool(st, 'NotebookEdit', 'n2.ipynb', true)
    markTool(st, 'MultiEdit', 'src/ui/b.ts', true)
    markTool(st, 'Bash', 'src/ui/c.ts', true)
    markTool(st, 'Grep', 'src/ui/c.ts', true)
    expect(Object.fromEntries(st.marks)).toEqual({
      'README.md': 'read', 'src/a.ts': 'edited', 'docs/x.md': 'edited', 'src/new.ts': 'created',
      'n1.ipynb': 'read', 'n2.ipynb': 'edited', 'src/ui/b.ts': 'edited',
    })
  })

  test('precedence: committed > created > edited > read', () => {
    const st = fresh()
    markTool(st, 'Write', 'src/new.ts', false)
    markTool(st, 'Read', 'src/new.ts', true)
    markTool(st, 'Edit', 'src/new.ts', true)
    expect(markOf(st, 'src/new.ts')).toBe('created')
    markTool(st, 'Read', 'src/a.ts', true)
    markTool(st, 'Edit', 'src/a.ts', true)
    markTool(st, 'Read', 'src/a.ts', true)
    expect(markOf(st, 'src/a.ts')).toBe('edited')
    st.committed = new Set(['src/new.ts', 'docs/x.md'])
    expect(markOf(st, 'src/new.ts')).toBe('committed')
    expect(markOf(st, 'docs/x.md')).toBe('committed')
    expect(markOf(st, 'README.md')).toBeUndefined()
  })

  test('Write to a new file in a new folder: file appears, folder rolls up green (review focus 2)', () => {
    const st = fresh()
    markTool(st, 'Write', 'new/deep/f.ts', false)
    expect(brief(st)).toEqual(['▸docs', '▸new:created', '▸src', '·README.md'])
    toggle(st, 'new')
    toggle(st, 'new/deep')
    expect(brief(st)).toContain('    ·f.ts:created')
  })

  test('a folder shows the strongest mark of its descendants', () => {
    const st = fresh()
    markTool(st, 'Read', 'src/a.ts', true)
    markTool(st, 'Edit', 'src/ui/c.ts', true)
    toggle(st, 'src')
    expect(brief(st)).toEqual(['▸docs', '▾src:edited', '  ▸ui:edited', '  ·a.ts:read', '·README.md'])
    st.committed = new Set(['src/ui/b.ts'])
    expect(brief(st)[1]).toBe('▾src:committed')
  })

  test('counts per mark and git changes', () => {
    const st = fresh()
    markTool(st, 'Read', 'README.md', true)
    markTool(st, 'Read', 'src/a.ts', true)
    markTool(st, 'Edit', 'src/a.ts', true)
    markTool(st, 'Write', 'z.ts', false)
    st.committed = new Set(['docs/x.md'])
    st.git.set('src/a.ts', 'M').set('z.ts', '?')
    expect(counts(st)).toEqual({ read: 1, edited: 1, created: 1, committed: 1, changed: 2 })
  })
})

describe('filter and changed-only', () => {
  test('filter by name shows matches with their folders opened', () => {
    const st = fresh()
    expect(brief(st, { filter: 'B.T' })).toEqual(['▾src', '  ▾ui', '    ·b.ts'])
    expect(brief(st, { filter: 'nothing' })).toEqual([])
  })

  test('changed only keeps marked or git-changed files and their ancestors', () => {
    const st = fresh()
    markTool(st, 'Read', 'src/ui/c.ts', true)
    st.git.set('README.md', 'M')
    expect(brief(st, { changedOnly: true })).toEqual(['▾src:read', '  ▾ui:read', '    ·c.ts:read', '·README.md'])
    expect(brief(st, { changedOnly: true, filter: 'readme' })).toEqual(['·README.md'])
  })
})

describe('row cap', () => {
  test('cap draws at most N rows and counts the rest', () => {
    const st = emptyState()
    setFiles(st, Array.from({ length: 450 }, (_, i) => `f${i}.ts`))
    const all = buildRows(st, {})
    expect(all.length).toBe(450)
    const { rows, more } = capRows(all)
    expect(rows.length).toBe(400)
    expect(more).toBe(50)
    expect(capRows(all.slice(0, 3))).toEqual({ rows: all.slice(0, 3), more: 0 })
  })

  test('20k files with nothing open builds only the top level fast (review focus 1)', () => {
    const st = emptyState()
    const files = Array.from({ length: 20_000 }, (_, i) => `node/pkg${i % 200}/f${i}.js`)
    const t0 = performance.now()
    setFiles(st, files)
    const rows = buildRows(st, {})
    expect(rows.map((r) => r.name)).toEqual(['node'])
    expect(performance.now() - t0).toBeLessThan(1000)
  })
})

describe('paths', () => {
  test('relPath keeps paths inside the root only', () => {
    expect(relPath('/r', '/r/src/a.ts')).toBe('src/a.ts')
    expect(relPath('/r/', '/r/a b/ü.ts')).toBe('a b/ü.ts')
    expect(relPath('/r', '/r/-lead.ts')).toBe('-lead.ts')
    expect(relPath('/r', '/r/x/../y.ts')).toBe('y.ts')
    expect(relPath('/r', 'rel/a.ts')).toBe('rel/a.ts')
    expect(relPath('/r', '/other/a.ts')).toBeNull()
    expect(relPath('/r', '/rx/a.ts')).toBeNull()
    expect(relPath('/r', '/r/../etc/passwd')).toBeNull()
    expect(relPath('/r', '/r')).toBeNull()
    expect(relPath('', '/r/a.ts')).toBeNull()
  })

  test('preview refusal: secret-looking names, and a real path outside the real root (symlinks)', () => {
    for (const p of ['.env', 'cfg/.env.local', 'tls/server.pem', 'a.KEY', 'id_rsa', 'home/id_ed25519.pub', 'aws-credentials.json', 'cert.p12']) {
      expect(previewRefusal(p, '/r', `/r/${p}`)).toBe('secret file, not previewed')
    }
    expect(previewRefusal('link.txt', '/r', '/r/.env')).toBe('secret file, not previewed')
    expect(previewRefusal('src/a.ts', '/r', '/r/src/a.ts')).toBeNull()
    expect(previewRefusal('src/a.ts', '/r/', '/r/src/a.ts')).toBeNull()
    expect(previewRefusal('link.ts', '/r', '/etc/passwd')).toBe('outside the project, not previewed')
    expect(previewRefusal('link.ts', '/r', '/rx/a.ts')).toBe('outside the project, not previewed')
    expect(previewRefusal('gone.ts', '/r', undefined)).toBe('outside the project, not previewed')
    expect(previewRefusal('a.ts', undefined, '/r/a.ts')).toBe('outside the project, not previewed')
    expect(previewRefusal('keys.md', '/r', '/r/keys.md')).toBeNull()
  })

  test('clipSource keeps the first 200 lines and stays under the element limit', () => {
    const long = Array.from({ length: 300 }, (_, i) => `line ${i}`).join('\n')
    const a = clipSource(long)
    expect(a.source.split('\n').length).toBe(200)
    expect(a.clipped).toBe(true)
    const wide = Array.from({ length: 50 }, () => 'x'.repeat(400)).join('\n')
    const b = clipSource(wide)
    expect(b.source.length).toBeLessThanOrEqual(10_000)
    expect(b.source.endsWith('x')).toBe(true)
    expect(clipSource('a\nb')).toEqual({ source: 'a\nb', clipped: false })
  })

  test('code source is free of control characters: CRLF, tabs, escapes', () => {
    expect(clipSource('a\r\n\tb\x1b[31mc\x07\r\n').source).toBe('a\n    b?[31mc?\n')
  })
})

describe('diff hunks (Code format diff takes unified-diff hunks only)', () => {
  const DIFF = [
    'diff --git a/a b.ts b/a b.ts', 'index 111..222 100644', '--- a/a b.ts', '+++ b/a b.ts',
    '@@ -1,2 +1,2 @@', ' keep', '-old', '+new', '\\ No newline at end of file',
    '@@ -10 +10 @@', '-x\ty', '+z', '',
  ].join('\n')

  test('drops git headers, the no-newline marker and the trailing empty line', () => {
    expect(diffHunks(DIFF)).toEqual({ source: '@@ -1,2 +1,2 @@\n keep\n-old\n+new\n@@ -10 +10 @@\n-x    y\n+z', dropped: 0 })
  })

  test('clips at a hunk boundary; null when no hunk fits or there is none', () => {
    expect(diffHunks(DIFF, 40)).toEqual({ source: '@@ -1,2 +1,2 @@\n keep\n-old\n+new', dropped: 1 })
    expect(diffHunks(DIFF, 10)).toBeNull()
    expect(diffHunks('diff --git a/x b/x\nBinary files a/x and b/x differ\n')).toBeNull()
    expect(diffHunks('')).toBeNull()
  })
})
