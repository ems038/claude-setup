import { expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, statSync } from 'node:fs'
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
