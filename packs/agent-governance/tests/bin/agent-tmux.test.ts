import { expect, test } from 'bun:test'
import { tmuxLayout } from '../../bin/agent-tmux.ts'

function fakeTmux(hasSession: boolean, current = '') {
  const calls: string[][] = []
  const run = (args: string[]) => {
    calls.push(args)
    if (args[0] === 'has-session') return { code: hasSession ? 0 : 1, out: '' }
    if (args[0] === 'display-message') return { code: 0, out: current }
    return { code: 0, out: '' }
  }
  return { calls, run }
}

test('a fresh layout: manager left, board right, counts in the status line, then attach', () => {
  const { calls, run } = fakeTmux(false)
  const res = tmuxLayout('/p/My Repo', {}, run)
  expect(res.code).toBe(0)
  const names = calls.map((c) => c[0])
  expect(names).toEqual(['has-session', 'new-session', 'split-window', 'set-option', 'set-option', 'select-pane', 'set-option', 'set-option', 'attach-session'])
  expect(calls[1].slice(0, -1)).toEqual(['new-session', '-d', '-s', 'agents-my-repo', '-c', '/p/My Repo', '-n', 'agents', '-x', '200', '-y', '50'])
  // Claude Code detects the terminal outside tmux at start: the manager waits for a client
  expect(calls[1].at(-1)).toBe("until tmux list-clients -t '=agents-my-repo' -F x | grep -q x; do sleep 0.2; done; exec claude")
  expect(calls[2]).toEqual(['split-window', '-h', '-t', 'agents-my-repo:agents', '-c', '/p/My Repo', '-l', '50%', 'agent-board --watch 3'])
  expect(calls[3].join(' ')).toContain('agent-board --counts')
  expect(calls.at(-1)).toEqual(['attach-session', '-t', 'agents-my-repo'])
})

test('an existing layout is only attached', () => {
  const { calls, run } = fakeTmux(true)
  expect(tmuxLayout('/p/repo', {}, run).code).toBe(0)
  expect(calls.map((c) => c[0])).toEqual(['has-session', 'set-option', 'set-option', 'attach-session'])
})

test('inside its own tmux session nothing is attached; inside another one it refuses with the switch command', () => {
  const own = fakeTmux(true, 'agents-repo')
  expect(tmuxLayout('/p/repo', { TMUX: '/tmp/t,1,0' }, own.run).code).toBe(0)
  expect(own.calls.some((c) => c[0] === 'attach-session')).toBe(false)
  const other = fakeTmux(false, 'work')
  const res = tmuxLayout('/p/repo', { TMUX: '/tmp/t,1,0' }, other.run)
  expect(res.code).toBe(1)
  expect(res.out).toContain('tmux switch-client -t agents-repo')
  expect(other.calls.some((c) => c[0] === 'new-session')).toBe(false)
})

test('images pass through tmux: allow-passthrough on the agents window, focus-events on the server, before attaching', () => {
  for (const existing of [false, true]) {
    const { calls, run } = fakeTmux(existing)
    tmuxLayout('/p/repo', {}, run)
    const attach = calls.findIndex((c) => c[0] === 'attach-session')
    const pass = calls.findIndex((c) => c.join(' ') === 'set-option -w -t agents-repo:agents allow-passthrough on')
    const focus = calls.findIndex((c) => c.join(' ') === 'set-option -s focus-events on')
    expect({ existing, pass: pass >= 0 && pass < attach, focus: focus >= 0 && focus < attach }).toEqual({ existing, pass: true, focus: true })
  }
})
