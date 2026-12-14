import { expect, test } from 'bun:test'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { meterArgs, plistXml, systemdUnit } from '../../bin/lib/service.ts'

test('meter arguments include the forward flags only with an aios url', () => {
  expect(meterArgs('/b/bun', '/p/agent-meter.ts', '', '/t')).toEqual(['/b/bun', '/p/agent-meter.ts', 'serve'])
  expect(meterArgs('/b/bun', '/p/agent-meter.ts', 'https://a.example', '/t')).toEqual(['/b/bun', '/p/agent-meter.ts', 'serve', '--forward', 'https://a.example/api/v0/agent-sessions/ingest', '--token-file', '/t'])
})

test('the plist escapes XML and lints', () => {
  const xml = plistXml(['/b/bun', '/p/m.ts', 'serve', '--forward', 'https://a.example/x?a=1&b=</string><string>evil'], '/home/u', '/home/u/.claude/agent-meter/meter.log')
  expect(xml).toContain('a=1&amp;b=&lt;/string&gt;&lt;string&gt;evil')
  expect(xml).not.toContain('<string>evil')
  const dir = mkdtempSync(join(tmpdir(), 'plist-'))
  const file = join(dir, 'x.plist')
  writeFileSync(file, xml)
  if (process.platform === 'darwin') expect(Bun.spawnSync(['plutil', '-lint', file]).exitCode).toBe(0)
})

test('the systemd unit quotes every argument and carries the forward flags', () => {
  const unit = systemdUnit(['/b/bun', '/p/with space/m.ts', 'serve', '--forward', 'https://a.example/x'], '/home/u')
  expect(unit).toContain('ExecStart="/b/bun" "/p/with space/m.ts" "serve" "--forward" "https://a.example/x"')
  expect(unit).toContain('Restart=always')
})

test('the systemd unit sets PATH and escapes $ so systemd does not expand it', () => {
  const unit = systemdUnit(['/b/bun', '/p/m.ts', 'serve', '--forward', 'https://a.example/x?k=$HOME'], '/home/u')
  expect(unit).toContain('Environment="PATH=/home/u/.local/bin:/usr/local/bin:/usr/bin:/bin"')
  expect(unit).toContain('k=$$HOME')
})
