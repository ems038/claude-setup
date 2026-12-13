#!/usr/bin/env bash
# Installs agent-governance roles and workflows. Copies (not symlinks): Claude Code
# refuses symlinked workflow files.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
if [[ "${1:-}" == "--team-hooks" ]]; then
  proj="$2"; settings="$proj/.claude/settings.json"; gate="$here/TEAM/hooks/task-gate.ts"
  mkdir -p "$proj/.claude"; [[ -f "$settings" ]] || echo '{}' > "$settings"
  bun -e "
    const f = '$settings'; const s = JSON.parse(await Bun.file(f).text()); s.hooks ??= {};
    const h = (m) => [{ hooks: [{ type: 'command', command: 'bun $gate ' + m }] }];
    s.hooks.TaskCreated = h('created'); s.hooks.TaskCompleted = h('completed'); s.hooks.TeammateIdle = h('idle');
    await Bun.write(f, JSON.stringify(s, null, 2));"
  echo "team hooks installed into $settings"
  exit 0
fi
target="$HOME/.claude"
if [[ "${1:-}" == "--target" ]]; then target="$2"; custom=1; else custom=0; fi

mkdir -p "$target/agents" "$target/workflows"
cp "$here"/agents/*.md "$target/agents/"
cp "$here"/workflows/*.js "$target/workflows/"

# Telemetry for agent-meter (spend per session → story points). Exporter fails silently when the
# meter is down; the endpoint is loopback only.
settings="$target/settings.json"
[[ -f "$settings" ]] || echo '{}' > "$settings"
SETTINGS="$settings" bun -e '
  const f = process.env.SETTINGS; const s = JSON.parse(await Bun.file(f).text());
  s.env = { ...(s.env ?? {}), CLAUDE_CODE_ENABLE_TELEMETRY: "1", OTEL_METRICS_EXPORTER: "otlp", OTEL_LOGS_EXPORTER: "otlp",
    OTEL_EXPORTER_OTLP_PROTOCOL: "http/json", OTEL_EXPORTER_OTLP_ENDPOINT: "http://127.0.0.1:4318" };
  await Bun.write(f, JSON.stringify(s, null, 2) + "\n");'

# agent-meter as a login service (real install only).
if [[ $custom -eq 0 && "$(uname)" == "Darwin" ]]; then
  plist="$HOME/Library/LaunchAgents/com.claude-setup.agent-meter.plist"
  mkdir -p "$HOME/Library/LaunchAgents" "$HOME/.claude/agent-meter"
  cat > "$plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.claude-setup.agent-meter</string>
  <key>ProgramArguments</key><array><string>$(command -v bun)</string><string>$here/bin/agent-meter.ts</string><string>serve</string>${AIOS_URL:+<string>--forward</string><string>$AIOS_URL/api/v0/agent-sessions/ingest</string><string>--token-file</string><string>$HOME/.claude/agent-meter/aios-token</string>}</array>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string></dict>
  <key>RunAtLoad</key><true/><key>KeepAlive</key><true/>
  <key>StandardErrorPath</key><string>$HOME/.claude/agent-meter/meter.log</string>
</dict></plist>
PLIST
  launchctl bootout "gui/$(id -u)/com.claude-setup.agent-meter" 2>/dev/null || true
  launchctl bootstrap "gui/$(id -u)" "$plist" && echo "agent-meter service loaded"
elif [[ $custom -eq 0 ]]; then
  unit="$HOME/.config/systemd/user/agent-meter.service"
  mkdir -p "$(dirname "$unit")"
  printf '[Unit]\nDescription=agent-meter\n[Service]\nExecStart=%s %s/bin/agent-meter.ts serve\nRestart=always\n[Install]\nWantedBy=default.target\n' "$(command -v bun)" "$here" > "$unit"
  systemctl --user daemon-reload && systemctl --user enable --now agent-meter.service
fi
cp "$here/TEAM/lead.md" "$target/agents/team-lead.md"
echo "installed $(ls "$here"/agents/*.md | wc -l | tr -d ' ') agents and $(ls "$here"/workflows/*.js | wc -l | tr -d ' ') workflow(s) into $target"

if [[ $custom -eq 0 ]]; then
  alias_line="alias claude-team='CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1 claude --effort xhigh --teammate-mode tmux'"
  grep -qxF "$alias_line" "$HOME/.zshrc" 2>/dev/null || echo "$alias_line" >> "$HOME/.zshrc"
  echo "plugin: claude plugin marketplace add $(cd "$here/../.." && pwd) && claude plugin install agent-governor@claude-setup"
fi
