#!/usr/bin/env bun
// agent-tmux [--root <dir>]
// One tmux session per project, `agents-<project>`: the manager `claude` on the left (≥ 50 %),
// `agent-board --watch 3` on the right (it opens attach panes for blocked agents), working /
// blocked / done counts in the status line. Re-running attaches to the existing layout.
import { basename } from 'node:path'
import { projectRoot } from './lib/cli.ts'
import { slug } from './lib/state.ts'

export type TmuxRun = (args: string[]) => { code: number; out: string }

export function tmuxLayout(root: string, env: Record<string, string | undefined>, tmux: TmuxRun): { code: number; out: string } {
  const session = `agents-${slug(basename(root))}`
  if (env.TMUX) {
    const current = tmux(['display-message', '-p', '#S']).out.trim()
    if (current !== session) return { code: 1, out: `inside tmux session "${current}"; open the agents layout with: tmux switch-client -t ${session} (create it first from outside tmux with agent-tmux)` }
  }
  if (tmux(['has-session', '-t', session]).code !== 0) {
    // Claude Code detects the terminal outside tmux (for images) at start: wait for a client first
    const manager = `until tmux list-clients -t '=${session}' -F x | grep -q x; do sleep 0.2; done; exec claude`
    tmux(['new-session', '-d', '-s', session, '-c', root, '-n', 'agents', '-x', '200', '-y', '50', manager])
    tmux(['split-window', '-h', '-t', `${session}:agents`, '-c', root, '-l', '50%', 'agent-board --watch 3'])
    tmux(['set-option', '-t', session, 'status-right', `#(cd '${root}' && agent-board --counts) %H:%M`])
    tmux(['set-option', '-t', session, 'status-interval', '5'])
    tmux(['select-pane', '-t', `${session}:agents.0`, '-T', 'manager'])
  }
  // images (kitty graphics from Claude Code and mods) pass through to Ghostty
  tmux(['set-option', '-w', '-t', `${session}:agents`, 'allow-passthrough', 'on'])
  tmux(['set-option', '-s', 'focus-events', 'on'])
  if (!env.TMUX) tmux(['attach-session', '-t', session])
  return { code: 0, out: session }
}

if (import.meta.main) {
  const argv = process.argv.slice(2)
  const root = argv[0] === '--root' && argv[1] ? argv[1] : await projectRoot()
  const run: TmuxRun = (args) => {
    const interactive = args[0] === 'attach-session'
    const p = Bun.spawnSync(['tmux', ...args], interactive ? { stdio: ['inherit', 'inherit', 'inherit'] } : {})
    return { code: p.exitCode ?? 1, out: interactive ? '' : p.stdout.toString() }
  }
  const res = tmuxLayout(root, process.env, run)
  if (res.code !== 0) console.error(res.out)
  process.exit(res.code)
}
