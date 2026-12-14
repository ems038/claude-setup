import { describe, expect, test } from 'claude-code/testing'
import { diffArgv, logArgv, lsFilesArgv, parseLog, parseLsFiles, parseStatus, rootArgv, statusArgv } from '../src/git.ts'

describe('argv', () => {
  test('every command is an argv array with -C root; paths only after -- (review focus 3)', () => {
    expect(rootArgv('/w d')).toEqual(['git', '-C', '/w d', 'rev-parse', '--show-toplevel'])
    expect(lsFilesArgv('/r')).toEqual(['git', '-C', '/r', 'ls-files', '-z', '-co', '--exclude-standard'])
    expect(statusArgv('/r')).toEqual(['git', '-C', '/r', 'status', '--porcelain=v2', '-z', '--branch'])
    expect(logArgv('/r', '2026-12-14T10:00:00.000Z')).toEqual(['git', '-C', '/r', 'log', '-z', '--name-only', '--format=', '--since=2026-12-14T10:00:00.000Z'])
    expect(diffArgv('/r', '-lead file.ts')).toEqual(['git', '-C', '/r', 'diff', 'HEAD', '--', '-lead file.ts'])
  })
})

describe('parsers', () => {
  test('ls-files -z: spaces, unicode, leading dash, duplicates', () => {
    expect(parseLsFiles('a b.ts\0src/ünï.ts\0-lead.ts\0a b.ts\0')).toEqual(['a b.ts', 'src/ünï.ts', '-lead.ts'])
    expect(parseLsFiles('')).toEqual([])
  })

  test('status porcelain v2 -z: branch, modified, added, deleted, rename, unmerged, untracked', () => {
    const out = [
      '# branch.oid 1234abcd',
      '# branch.head feat/x',
      '# branch.upstream origin/feat/x',
      '# branch.ab +1 -0',
      '1 .M N... 100644 100644 100644 aaa bbb src/a b.ts',
      '1 A. N... 000000 100644 100644 000 ccc staged.ts',
      '1 D. N... 100644 000000 000000 ddd 000 del.ts',
      '1 MD N... 100644 100644 000000 eee fff both.ts',
      '2 R. N... 100644 100644 100644 ggg ggg R100 new name.ts',
      'old name.ts',
      'u UU N... 100644 100644 100644 100644 h1 h2 h3 conflict.ts',
      '? ünï dir/-x.txt',
      '! ignored.log',
      '',
    ].join('\0')
    const s = parseStatus(out)
    expect(s.branch).toBe('feat/x')
    expect(Object.fromEntries(s.files)).toEqual({
      'src/a b.ts': 'M', 'staged.ts': 'A', 'del.ts': 'D', 'both.ts': 'D', 'new name.ts': 'R', 'conflict.ts': 'U', 'ünï dir/-x.txt': '?',
    })
  })

  test('status: detached head and empty output', () => {
    expect(parseStatus('# branch.oid abc\0# branch.head (detached)\0').branch).toBe('(detached)')
    expect(parseStatus('')).toEqual({ branch: '', files: new Map() })
  })

  test('log -z --name-only: paths of every commit since the start', () => {
    expect([...parseLog('\nsrc/a.ts\0a b.ts\0\0\nsrc/a.ts\0ü.md\0')]).toEqual(['src/a.ts', 'a b.ts', 'ü.md'])
    expect(parseLog('').size).toBe(0)
  })
})
