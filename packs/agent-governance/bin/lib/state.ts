// Run state of agent sessions: one JSON file per project root, written atomically.
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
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
export const EVENTS_FILE = '.superpowers/runs/events.jsonl'
export const WORKTREES_DIR = '.claude/worktrees'
export const MAX_ROUNDS = 3
export const MAX_RUNNING = 4
export const MAX_PANES = 3
export const TOKENS_PER_POINT = 250_000
/** Sessions that hold a slot: counted by the spawn limit, checked for path clashes. */
export const ACTIVE: ReadonlySet<string> = new Set(['running', 'paused'])
/** Sessions that can still be re-briefed or merged. */
export const OPEN: ReadonlySet<string> = new Set(['running', 'paused', 'done'])

/** Project roots of listed sessions. An agent may report its worktree as cwd instead of the root. */
export function runRoots(agents: { cwd?: string }[]): string[] {
  const root = (cwd: string) => { const i = cwd.lastIndexOf(`/${WORKTREES_DIR}/`); return i < 0 ? cwd : cwd.slice(0, i) }
  return [...new Set(agents.flatMap((a) => (a.cwd ? [root(a.cwd)] : [])))]
}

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

/** Read-modify-write of one record against the latest state on disk. */
export function updateSession(root: string, name: string, patch: Partial<SessionRecord>): void {
  const state = readState(root)
  state.sessions[name] = { ...state.sessions[name], ...patch }
  writeState(root, state)
}

export function logEvent(root: string, event: object): void {
  const file = join(root, EVENTS_FILE)
  mkdirSync(dirname(file), { recursive: true })
  appendFileSync(file, JSON.stringify({ ts: new Date().toISOString(), ...event }) + '\n')
}

export function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

export function sessionName(role: string, task: string): string {
  return slug(`${role}-${task}`)
}

/** The 8-character id that stop / rm / attach take. */
export const shortId = (sessionId: string) => sessionId.slice(0, 8)

/** Literal part of an allowed-path glob: `./src/**` → `src/`. */
export const pathPrefix = (p: string) => p.replace(/^\.\//, '').split('*')[0]

export function pathsOverlap(a: string[], b: string[]): boolean {
  return a.some((x) => b.some((y) => {
    const [px, py] = [pathPrefix(x), pathPrefix(y)]
    return px.startsWith(py) || py.startsWith(px)
  }))
}

/** `<root>/.claude/worktrees/<name>/…` → { root, name }; anything else → null. */
export function rootOf(path: string): { root: string; name: string } | null {
  const m = path.match(/^(.*?)\/\.claude\/worktrees\/([^/]+)/)
  return m ? { root: m[1], name: m[2] } : null
}
