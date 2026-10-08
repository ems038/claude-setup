#!/usr/bin/env bun
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const mode = process.argv[2]
const payload = JSON.parse(await Bun.stdin.text()) as Record<string, any>
const cwd: string = payload.cwd ?? process.cwd()
const file = join(cwd, '.superpowers/runs/current-phase.json')
if (!existsSync(file)) process.exit(0)
const h = JSON.parse(readFileSync(file, 'utf8'))
if (h.approved_by_matej !== true) process.exit(0)

const subject = String(payload.task_subject ?? '')
const id = /^([TP])(\d+)\b/.exec(subject.trim())

function block(msg: string): never {
  console.error(msg)
  process.exit(2)
}

if (mode === 'created') {
  if (!id) block(`Task "${subject}" is not in phase ${h.phase}: subjects must start with T<n> or P<n>.`)
  const n = Number(id[2])
  if (id[1] === 'T' && !h.tasks.includes(n)) block(`Task T${n} is not in phase ${h.phase} (tasks: ${h.tasks.join(', ')}).`)
  if (id[1] === 'P' && n !== h.phase) block(`P${n} is not the current phase ${h.phase}.`)
  process.exit(0)
}

if (mode === 'completed') {
  if (id && id[1] === 'T') {
    const r = Bun.spawnSync(['bash', '-lc', h.verify_cmd], { cwd })
    if (r.exitCode !== 0) block(`Verify command failed for ${subject}: ${r.stderr.toString().slice(-400)}`)
  }
  process.exit(0)
}

// TeammateIdle carries only teammate_name and team_name: no open-task signal, so it is logged, never blocked.
process.exit(0)
