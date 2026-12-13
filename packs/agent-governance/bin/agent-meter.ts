#!/usr/bin/env bun
// agent-meter serve [--port 4318] [--forward <url>] [--token-file <f>]   OTLP receiver + poller
// agent-meter status <sessionId>                                          print one meter file
// Meter files live in ~/.claude/agent-meter/; agents.json there is the latest `claude agents`.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { enforceAll } from './agent-enforce.ts'
import { runClaude } from './agent-spawn.ts'
import { Forwarder, forwardProblem, METER_DIR, readMeter, startMeter } from './lib/meter.ts'

function flag(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(name)
  return i >= 0 ? argv[i + 1] : undefined
}

if (import.meta.main) {
  const [cmd, ...argv] = process.argv.slice(2)
  if (cmd === 'status' && argv[0]) {
    console.log(JSON.stringify(readMeter(METER_DIR, argv[0])))
  } else if (cmd === 'serve') {
    const url = flag(argv, '--forward')
    const tokenFile = flag(argv, '--token-file')
    const token = tokenFile && existsSync(tokenFile) ? readFileSync(tokenFile, 'utf8').trim() : ''
    const problem = url ? forwardProblem(url, token) : null
    if (problem) console.error(`agent-meter: ${problem}`)
    const forwarder = url && !problem ? new Forwarder(url, token) : null
    const server = startMeter({
      port: Number(flag(argv, '--port') ?? 4318), dir: METER_DIR, pollMs: 5000,
      onPoll: async () => {
        const res = await runClaude(['agents', '--json', '--all'], homedir())
        const agents = JSON.parse(res.stdout || '[]') as { sessionId?: string; cwd?: string }[]
        writeFileSync(join(METER_DIR, 'agents.json'), JSON.stringify(agents))
        await enforceAll(agents, METER_DIR, { runClaude })
        if (forwarder) {
          const meters = Object.fromEntries(agents.flatMap((a) => (a.sessionId ? [[a.sessionId, readMeter(METER_DIR, a.sessionId)]] : [])))
          await forwarder.send({ agents, meters })
        }
      },
    })
    console.log(`agent-meter listening on http://${server.hostname}:${server.port}`)
  } else {
    console.error('usage: agent-meter serve [--port 4318] [--forward <url>] [--token-file <f>] | agent-meter status <sessionId>')
    process.exit(2)
  }
}
