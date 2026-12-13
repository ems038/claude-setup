import { expect, test } from 'bun:test'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const INSTALL = join(import.meta.dir, '../install.sh')

test('install --target writes the telemetry env for the meter into the target settings only', () => {
  const target = mkdtempSync(join(tmpdir(), 'install-'))
  const p = Bun.spawnSync(['bash', INSTALL, '--target', target])
  expect(p.exitCode).toBe(0)
  const env = JSON.parse(readFileSync(join(target, 'settings.json'), 'utf8')).env
  expect(env).toMatchObject({
    CLAUDE_CODE_ENABLE_TELEMETRY: '1', OTEL_METRICS_EXPORTER: 'otlp', OTEL_LOGS_EXPORTER: 'otlp',
    OTEL_EXPORTER_OTLP_PROTOCOL: 'http/json', OTEL_EXPORTER_OTLP_ENDPOINT: 'http://127.0.0.1:4318',
  })
})
