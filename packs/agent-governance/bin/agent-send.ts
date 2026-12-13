#!/usr/bin/env bun
// agent-send <name> (--message <text> | --file <f>)
// Re-briefs an agent session: one round each, at most MAX_ROUNDS (the spawn brief is round 0).
// Delivery: claude stop → wait until the process is gone → claude --bg --resume <uuid> with no
// flags (a live process or extra flags would fork a copy). Exit 0 delivered, 1 failed, 2 usage,
// 3 round limit.
import { readFileSync } from 'node:fs'
import { runClaude, type RunClaude } from './agent-spawn.ts'
import { finish, projectRoot } from './lib/cli.ts'
import { MAX_ROUNDS, OPEN, readState, shortId, updateSession } from './lib/state.ts'

export type SendDeps = {
  runClaude: RunClaude
  sleep: (ms: number) => Promise<void>
  timeoutMs: number
  pollMs: number
}

async function waitStopped(id: string, root: string, deps: SendDeps): Promise<boolean> {
  for (let waited = 0; waited <= deps.timeoutMs; waited += deps.pollMs) {
    const res = await deps.runClaude(['agents', '--json', '--all'], root)
    const row = (JSON.parse(res.stdout || '[]') as { id: string; pid: number | null }[]).find((s) => s.id === id)
    if (!row || row.pid == null) return true
    await deps.sleep(deps.pollMs)
  }
  return false
}

export async function sendToAgent(argv: string[], root: string, deps: SendDeps): Promise<{ code: number; out: string }> {
  const [name, flag, value] = argv
  if (!name || !value || (flag !== '--message' && flag !== '--file')) return { code: 2, out: 'usage: agent-send <name> (--message <text> | --file <f>)' }
  const message = flag === '--file' ? readFileSync(value, 'utf8').trim() : value
  const rec = readState(root).sessions[name]
  if (!rec || !OPEN.has(rec.status)) return { code: 1, out: `no open session named ${name}` }
  if (rec.round >= MAX_ROUNDS) return { code: 3, out: `round limit: ${name} had ${MAX_ROUNDS} re-briefs; decide (new agent, better brief) or ask Matej` }
  const id = shortId(rec.sessionId)
  await deps.runClaude(['stop', id], root)
  if (!(await waitStopped(id, root, deps))) return { code: 1, out: `${name} did not stop within ${deps.timeoutMs} ms; nothing sent` }
  const round = rec.round + 1
  const res = await deps.runClaude(['--bg', '--resume', rec.sessionId, `[manager round ${round}] ${message}`], root)
  if (res.code !== 0) return { code: 1, out: `resume failed: ${res.stderr.trim()}` }
  updateSession(root, name, { round, status: 'running' })
  return { code: 0, out: `${name}: round ${round}/${MAX_ROUNDS} delivered` }
}

if (import.meta.main) {
  finish(await sendToAgent(process.argv.slice(2), await projectRoot(), { runClaude, sleep: Bun.sleep, timeoutMs: 30_000, pollMs: 1_000 }))
}
