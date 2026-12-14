#!/usr/bin/env bash
# Installs agent-governance roles and workflows. Copies (not symlinks): Claude Code
# refuses symlinked workflow files.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
target="$HOME/.claude"
if [[ "${1:-}" == "--target" ]]; then target="$2"; custom=1; else custom=0; fi

mkdir -p "$target/agents" "$target/workflows" "$target/skills"
cp "$here"/agents/*.md "$target/agents/"
cp "$here"/workflows/*.js "$target/workflows/"
rm -f "$target/workflows/phase-run.js" # retired subagent engine: /phase-run is the skill now
cp -R "$here"/skills/. "$target/skills/"

# Agent session tools on PATH (symlinks keep them current with this checkout).
bin_dir=$([[ $custom -eq 1 ]] && echo "$target/bin" || echo "$HOME/.local/bin")
mkdir -p "$bin_dir"
for cli in agent-spawn agent-send agent-merge agent-board agent-tmux agent-meter; do
  chmod +x "$here/bin/$cli.ts"
  ln -sf "$here/bin/$cli.ts" "$bin_dir/$cli"
done
chmod +x "$here/hooks/agent-hook.sh"

# Telemetry for agent-meter (spend per session → story points). Exporter fails silently when the
# meter is down; the endpoint is loopback only.
settings="$target/settings.json"
[[ -f "$settings" ]] || echo '{}' > "$settings"
SETTINGS="$settings" AGENT_HOOK="$here/hooks/agent-hook.sh" bun -e '
  const { renameSync, writeFileSync } = require("node:fs");
  const f = process.env.SETTINGS; const s = JSON.parse(await Bun.file(f).text());
  const hook = process.env.AGENT_HOOK;
  s.hooks ??= {};
  const wire = (event, arg, matcher) => {
    const cmd = `${hook} ${arg}`;
    const groups = (s.hooks[event] ??= []);
    // drop entries of this hook from an older checkout path, keep everything else untouched
    for (const g of groups) g.hooks = (g.hooks ?? []).filter((h) => h.command === cmd || !String(h.command ?? "").endsWith(`/agent-hook.sh ${arg}`));
    s.hooks[event] = groups.filter((g) => g.hooks.length);
    if (!s.hooks[event].some((g) => g.hooks.some((h) => h.command === cmd)))
      s.hooks[event].push({ ...(matcher ? { matcher } : {}), hooks: [{ type: "command", command: cmd }] });
  };
  wire("PreToolUse", "guard", "Bash|Edit|Write|MultiEdit|NotebookEdit");
  wire("UserPromptSubmit", "intervention");
  wire("Notification", "attention");
  const ours = "http://127.0.0.1:4318";
  const env = { ...(s.env ?? {}) };
  if (env.OTEL_EXPORTER_OTLP_ENDPOINT && env.OTEL_EXPORTER_OTLP_ENDPOINT !== ours)
    console.log(`agent-meter: keeping your OTEL_EXPORTER_OTLP_ENDPOINT (${env.OTEL_EXPORTER_OTLP_ENDPOINT}); point a collector at ${ours} to feed the meter`);
  s.env = { CLAUDE_CODE_ENABLE_TELEMETRY: "1", OTEL_METRICS_EXPORTER: "otlp", OTEL_EXPORTER_OTLP_PROTOCOL: "http/json", OTEL_EXPORTER_OTLP_ENDPOINT: ours, ...env };
  const tmp = `${f}.${process.pid}.tmp`; // atomic: a crash never truncates settings.json
  writeFileSync(tmp, JSON.stringify(s, null, 2) + "\n");
  renameSync(tmp, f);'

# agent-meter: private state dir, optional aios forwarding token, login service. With --target
# the service file is only written into the target (tests); a real install loads it.
meter_dir="$target/agent-meter"
mkdir -p "$meter_dir" && chmod 700 "$meter_dir"
token_file="$meter_dir/aios-token"
url_file="$meter_dir/aios-url" # remembered so a re-install without AIOS_URL keeps forwarding
if [[ -n "${AIOS_URL:-}" ]]; then printf '%s\n' "$AIOS_URL" > "$url_file"; elif [[ -s "$url_file" ]]; then AIOS_URL=$(cat "$url_file"); fi
if [[ -n "${AIOS_URL:-}" && ! -s "$token_file" ]]; then
  (umask 077 && openssl rand -hex 32 > "$token_file")
  echo "aios token created in $token_file; set the same value as agent_meter_token in aios settings"
fi
[[ -f "$token_file" ]] && chmod 600 "$token_file"
service_kind=$([[ "$(uname)" == "Darwin" ]] && echo plist || echo systemd)
if [[ $custom -eq 1 ]]; then
  dest="$target/$([[ $service_kind == plist ]] && echo com.claude-setup.agent-meter.plist || echo agent-meter.service)"
  bun "$here/bin/lib/service.ts" "$service_kind" "$dest" "${AIOS_URL:-}" "$token_file"
elif [[ $service_kind == plist ]]; then
  plist="$HOME/Library/LaunchAgents/com.claude-setup.agent-meter.plist"
  mkdir -p "$HOME/Library/LaunchAgents"
  bun "$here/bin/lib/service.ts" plist "$plist" "${AIOS_URL:-}" "$token_file"
  launchctl bootout "gui/$(id -u)/com.claude-setup.agent-meter" 2>/dev/null || true
  for attempt in 1 2 3; do # bootstrap right after bootout can fail with "Input/output error"
    launchctl bootstrap "gui/$(id -u)" "$plist" 2>/dev/null && { echo "agent-meter service loaded"; break; }
    sleep 1
  done
else
  unit="$HOME/.config/systemd/user/agent-meter.service"
  mkdir -p "$(dirname "$unit")"
  bun "$here/bin/lib/service.ts" systemd "$unit" "${AIOS_URL:-}" "$token_file"
  systemctl --user daemon-reload && systemctl --user enable --now agent-meter.service
fi
echo "installed $(ls "$here"/agents/*.md | wc -l | tr -d ' ') agents and $(ls "$here"/workflows/*.js | wc -l | tr -d ' ') workflow(s) into $target"

if [[ $custom -eq 0 ]]; then
  echo "plugin: claude plugin marketplace add $(cd "$here/../.." && pwd) && claude plugin install agent-governor@claude-setup"
fi
