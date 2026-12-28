import { expect, test } from 'bun:test'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathsOverlap, readState, rootOf, runRoots, sessionName, SESSIONS_FILE, writeState, type RunState } from '../../bin/lib/state.ts'

const record = (name: string) => ({
  name, role: 'implementer', task: 't1', sessionId: 'abcd1234-0000', worktree: `/r/.claude/worktrees/${name}`,
  branch: `worktree-${name}`, storyPoints: 3, round: 0, status: 'running' as const, ownerInterventions: 0,
  allowedPaths: ['src/'], startedAt: '2026-12-13T00:00:00Z',
})

test('writeState then readState round-trips and leaves no temp file', () => {
  const root = mkdtempSync(join(tmpdir(), 'state-'))
  const s: RunState = { run: 'phase-1', sessions: { 'implementer-t1': record('implementer-t1') } }
  writeState(root, s)
  expect(readState(root)).toEqual(s)
  expect(readdirSync(join(root, '.superpowers/runs'))).toEqual(['sessions.json'])
})

test('readState of a fresh root is empty', () => {
  const root = mkdtempSync(join(tmpdir(), 'state-'))
  expect(readState(root)).toEqual({ run: '', sessions: {} })
  expect(SESSIONS_FILE).toBe('.superpowers/runs/sessions.json')
})

test('sessionName slugs role and task', () => {
  expect(sessionName('implementer', 'T 17/a·b')).toBe('implementer-t-17-a-b')
  expect(sessionName('code-reviewer', 'P4')).toBe('code-reviewer-p4')
})

test('pathsOverlap compares directory and glob prefixes', () => {
  expect(pathsOverlap(['src/a/'], ['src/a/b.ts'])).toBe(true)
  expect(pathsOverlap(['src/a/'], ['src/b/'])).toBe(false)
  expect(pathsOverlap(['./src/**'], ['src/x.ts'])).toBe(true)
  expect(pathsOverlap([], ['src/'])).toBe(false)
})

test('rootOf maps a worktree path to its project root and session name', () => {
  expect(rootOf('/p/repo/.claude/worktrees/implementer-t1/src')).toEqual({ root: '/p/repo', name: 'implementer-t1' })
  expect(rootOf('/p/repo/src')).toBeNull()
})

test('runRoots: an agent cannot pass a folder nested in its worktree off as a project root', () => {
  // a forged root would dodge the local-only check (.claude/vault.json) and the budget stop
  expect(runRoots([{ cwd: '/p/repo/.claude/worktrees/a/src/.claude/worktrees/z' }, { cwd: '/p/repo' }, {}])).toEqual(['/p/repo'])
})
