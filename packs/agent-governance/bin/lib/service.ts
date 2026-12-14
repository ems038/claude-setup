// Login service definitions for agent-meter (launchd on macOS, systemd user unit on Linux),
// generated with proper escaping. CLI: bun service.ts <plist|systemd> <dest> <aiosUrl> <tokenFile>
import { writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export function meterArgs(bun: string, meter: string, aiosUrl: string, tokenFile: string): string[] {
  const base = [bun, meter, 'serve']
  return aiosUrl ? [...base, '--forward', `${aiosUrl.replace(/\/$/, '')}/api/v0/agent-sessions/ingest`, '--token-file', tokenFile] : base
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function plistXml(args: string[], home: string, logFile: string): string {
  const path = `${home}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin`
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.claude-setup.agent-meter</string>
  <key>ProgramArguments</key><array>${args.map((a) => `<string>${xml(a)}</string>`).join('')}</array>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>${xml(path)}</string></dict>
  <key>RunAtLoad</key><true/><key>KeepAlive</key><true/>
  <key>StandardErrorPath</key><string>${xml(logFile)}</string>
</dict></plist>
`
}

const quote = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/%/g, '%%').replace(/\$/g, '$$$$')}"`

export function systemdUnit(args: string[], home: string): string {
  const path = `${home}/.local/bin:/usr/local/bin:/usr/bin:/bin` // the meter calls `claude`
  return `[Unit]\nDescription=agent-meter (claude-setup)\n[Service]\nEnvironment=${quote(`PATH=${path}`)}\nExecStart=${args.map(quote).join(' ')}\nRestart=always\n[Install]\nWantedBy=default.target\n`
}

if (import.meta.main) {
  const [kind, dest, aiosUrl = '', tokenFile = ''] = process.argv.slice(2)
  const args = meterArgs(process.execPath, join(import.meta.dir, '..', 'agent-meter.ts'), aiosUrl, tokenFile)
  const log = join(homedir(), '.claude', 'agent-meter', 'meter.log')
  writeFileSync(dest, kind === 'plist' ? plistXml(args, homedir(), log) : systemdUnit(args, homedir()))
}
