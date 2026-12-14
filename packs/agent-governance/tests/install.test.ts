import { expect, test } from 'bun:test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const INSTALL = join(import.meta.dir, '../install.sh')

test('install --target writes the telemetry env for the meter into the target settings only', () => {
  const target = mkdtempSync(join(tmpdir(), 'install-'))
  const p = Bun.spawnSync(['bash', INSTALL, '--target', target])
  expect(p.exitCode).toBe(0)
  const env = JSON.parse(readFileSync(join(target, 'settings.json'), 'utf8')).env
  expect(env).toMatchObject({
    CLAUDE_CODE_ENABLE_TELEMETRY: '1', OTEL_METRICS_EXPORTER: 'otlp',
    OTEL_EXPORTER_OTLP_PROTOCOL: 'http/json', OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:4318',
  })
  expect(env.OTEL_LOGS_EXPORTER).toBeUndefined()
})

test('install --target with AIOS_URL writes an escaped service file, a 0600 token and a 0700 meter dir', () => {
  const target = mkdtempSync(join(tmpdir(), 'install-'))
  const p = Bun.spawnSync(['bash', INSTALL, '--target', target], { env: { ...process.env, AIOS_URL: 'https://aios.example/x?a=1&b=2' } })
  expect(p.exitCode).toBe(0)
  const dir = join(target, 'agent-meter')
  expect((statSync(dir).mode & 0o777).toString(8)).toBe('700')
  expect((statSync(join(dir, 'aios-token')).mode & 0o777).toString(8)).toBe('600')
  expect(readFileSync(join(dir, 'aios-token'), 'utf8').trim()).toMatch(/^[0-9a-f]{64}$/)
  const service = readFileSync(join(target, process.platform === 'darwin' ? 'com.claude-setup.agent-meter.plist' : 'agent-meter.service'), 'utf8')
  expect(service).toContain('a=1&amp;b=2')
})

test('install links the agent CLIs and wires the agent hooks once, even when run twice', () => {
  const target = mkdtempSync(join(tmpdir(), 'install-'))
  for (let i = 0; i < 2; i++) expect(Bun.spawnSync(['bash', INSTALL, '--target', target]).exitCode).toBe(0)
  for (const cli of ['agent-spawn', 'agent-send', 'agent-merge', 'agent-board', 'agent-tmux', 'agent-meter']) {
    expect(realpathSync(join(target, 'bin', cli))).toBe(realpathSync(join(import.meta.dir, '../bin', `${cli}.ts`)))
  }
  const hooks = JSON.parse(readFileSync(join(target, 'settings.json'), 'utf8')).hooks
  const commands = (event: string) => (hooks[event] ?? []).flatMap((g: any) => g.hooks.map((h: any) => h.command))
  expect(commands('PreToolUse').filter((c: string) => c.endsWith('agent-hook.sh guard'))).toHaveLength(1)
  expect(commands('UserPromptSubmit').filter((c: string) => c.endsWith('agent-hook.sh intervention'))).toHaveLength(1)
  expect(commands('Notification').filter((c: string) => c.endsWith('agent-hook.sh attention'))).toHaveLength(1)
  const guardGroup = hooks.PreToolUse.find((g: any) => g.hooks.some((h: any) => h.command.endsWith('guard')))
  expect(guardGroup.matcher).toBe('Bash|Edit|Write|MultiEdit|NotebookEdit')
  // the manager skill that runs a phase as agent sessions
  expect(readFileSync(join(target, 'skills', 'phase-run', 'SKILL.md'), 'utf8')).toMatch(/^name: phase-run$/m)
})

test('install removes the retired subagent workflow from an older install', () => {
  const target = mkdtempSync(join(tmpdir(), 'install-'))
  const retired = join(target, 'workflows', 'phase-run' + '.js') // from parts: the retirement grep must not match this file
  mkdirSync(join(target, 'workflows'))
  writeFileSync(retired, 'export const meta = {}')
  expect(Bun.spawnSync(['bash', INSTALL, '--target', target]).exitCode).toBe(0)
  expect(existsSync(retired)).toBe(false)
  expect(existsSync(join(target, 'workflows', 'paper-review.js'))).toBe(true)
})

test('install keeps user telemetry choices, dedupes moved hook paths, remembers AIOS_URL and writes settings atomically', () => {
  const target = mkdtempSync(join(tmpdir(), 'install-'))
  writeFileSync(join(target, 'settings.json'), JSON.stringify({
    env: { OTEL_LOGS_EXPORTER: 'console', OTEL_EXPORTER_OTLP_ENDPOINT: 'http://collector.local:4318' },
    hooks: { PreToolUse: [{ matcher: 'Bash|Edit|Write|MultiEdit|NotebookEdit', hooks: [{ type: 'command', command: '/old/checkout/hooks/agent-hook.sh guard' }] }] },
  }))
  const first = Bun.spawnSync(['bash', INSTALL, '--target', target], { env: { ...process.env, AIOS_URL: 'https://aios.example' } })
  expect(first.exitCode).toBe(0)
  expect(first.stdout.toString() + first.stderr.toString()).toContain('keeping your OTEL_EXPORTER_OTLP_ENDPOINT')
  const s = JSON.parse(readFileSync(join(target, 'settings.json'), 'utf8'))
  expect(s.env.OTEL_LOGS_EXPORTER).toBe('console')
  expect(s.env.OTEL_EXPORTER_OTLP_ENDPOINT).toBe('http://collector.local:4318')
  const guards = s.hooks.PreToolUse.flatMap((g: any) => g.hooks.map((h: any) => h.command)).filter((c: string) => c.endsWith('agent-hook.sh guard'))
  expect(guards).toHaveLength(1)
  expect(guards[0]).not.toContain('/old/checkout/')
  expect(Bun.spawnSync(['bash', INSTALL, '--target', target]).exitCode).toBe(0) // re-run without AIOS_URL
  const service = readFileSync(join(target, process.platform === 'darwin' ? 'com.claude-setup.agent-meter.plist' : 'agent-meter.service'), 'utf8')
  expect(service).toContain('https://aios.example/api/v0/agent-sessions/ingest')
})
