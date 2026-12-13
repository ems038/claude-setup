// Run state of agent sessions: one JSON file per project root, written atomically.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export type SessionStatus = 'running' | 'paused' | 'done' | 'merged' | 'failed' | 'lost'

export type SessionRecord = {
  name: string
  role: string
  task: string
  sessionId: string
  worktree: string
  branch: string
  storyPoints: number
  round: number
  status: SessionStatus
  ownerInterventions: number
  allowedPaths: string[]
  startedAt: string
}

export type RunState = { run: string; sessions: Record<string, SessionRecord> }

export const SESSIONS_FILE = '.superpowers/runs/sessions.json'
export const WORKTREES_DIR = '.claude/worktrees'
export const MAX_ROUNDS = 3
export const MAX_RUNNING = 4
export const TOKENS_PER_POINT = 250_000

export function readState(root: string): RunState {
  const file = join(root, SESSIONS_FILE)
  if (!existsSync(file)) return { run: '', sessions: {} }
  return JSON.parse(readFileSync(file, 'utf8')) as RunState
}

export function writeState(root: string, s: RunState): void {
  const file = join(root, SESSIONS_FILE)
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, JSON.stringify(s, null, 2) + '\n')
  renameSync(tmp, file)
}

export function sessionName(role: string, task: string): string {
  return `${role}-${task}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

const prefix = (p: string) => p.replace(/^\.\//, '').split('*')[0]

export function pathsOverlap(a: string[], b: string[]): boolean {
  return a.some((x) => b.some((y) => {
    const [px, py] = [prefix(x), prefix(y)]
    return px.startsWith(py) || py.startsWith(px)
  }))
}

/** `<root>/.claude/worktrees/<name>/…` → { root, name }; anything else → null. */
export function rootOf(path: string): { root: string; name: string } | null {
  const m = path.match(/^(.*)\/\.claude\/worktrees\/([^/]+)/)
  return m ? { root: m[1], name: m[2] } : null
}
