// Waiting for an agent session's process to exit, shared by agent-send and agent-merge.
import type { RunClaude } from '../agent-spawn.ts'

export type WaitOptions = { sleep: (ms: number) => Promise<void>; timeoutMs: number; pollMs: number }

/** True once `claude agents` lists the session without a pid (or not at all). A failed or
 * unreadable listing never counts as stopped. */
export async function waitStopped(runClaude: RunClaude, root: string, shortId: string, sessionId: string, o: WaitOptions): Promise<boolean> {
  for (let waited = 0; waited <= o.timeoutMs; waited += o.pollMs) {
    const res = await runClaude(['agents', '--json', '--all'], root)
    let rows: { id?: string; sessionId?: string; pid?: number | null }[] | null = null
    try { rows = res.code === 0 ? JSON.parse(res.stdout || '[]') : null } catch { rows = null }
    if (rows) {
      const row = rows.find((r) => r.sessionId === sessionId || r.id === shortId)
      if (!row || row.pid == null) return true
    }
    await o.sleep(o.pollMs)
  }
  return false
}
