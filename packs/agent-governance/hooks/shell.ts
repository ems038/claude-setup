// Minimal shell reader for the agent guard: quote-aware tokens, command separators, redirections,
// nested scripts ($(…), `…`, bash -c, eval) and `cd` tracking. Unknown constructs fail toward
// "forbidden" or "write target", never toward silence.
import { basename, isAbsolute, resolve } from 'node:path'

const SEPARATORS = new Set([';', '&&', '||', '|', '&', '\n', '(', ')'])
const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash'])
const PREFIXES = new Set(['env', 'command', 'nohup', 'time', 'exec', 'nice', 'sudo', 'xargs'])
const SPAWNERS = new Set(['claude', 'agent-spawn', 'agent-send', 'agent-merge', 'agent-tmux'])
const DEST_LAST = new Set(['cp', 'mv', 'ln', 'install', 'rsync'])
const ALL_ARGS = new Set(['rm', 'rmdir', 'touch', 'mkdir', 'truncate', 'chmod'])

export type Analysis = { forbidden: string | null; targets: { path: string; cwd: string | null }[] }

/** Split into tokens; operators and redirections are their own tokens; quotes removed. */
export function tokenize(s: string): { tokens: string[]; nested: string[] } {
  const tokens: string[] = []
  const nested: string[] = []
  let word = ''
  let inWord = false
  const push = () => { if (inWord) tokens.push(word); word = ''; inWord = false }
  let i = 0
  const capture = (open: string, close: string) => { // returns inner text of $( … ) or ` … `
    let depth = 1
    let j = i
    while (j < s.length && depth > 0) {
      if (s[j] === open && open !== close) depth++
      else if (s[j] === close) depth--
      j++
    }
    nested.push(s.slice(i, j - 1))
    i = j
  }
  while (i < s.length) {
    const c = s[i]
    if (c === "'") { const j = s.indexOf("'", i + 1); word += s.slice(i + 1, j < 0 ? s.length : j); inWord = true; i = j < 0 ? s.length : j + 1; continue }
    if (c === '"') {
      i++
      inWord = true
      while (i < s.length && s[i] !== '"') {
        if (s[i] === '\\' && i + 1 < s.length) { word += s[i + 1]; i += 2; continue }
        if (s[i] === '$' && s[i + 1] === '(') { i += 2; capture('(', ')'); word += '$(…)'; continue }
        if (s[i] === '`') { i++; capture('`', '`'); word += '`…`'; continue }
        word += s[i++]
      }
      i++
      continue
    }
    if (c === '\\' && i + 1 < s.length) { word += s[i + 1]; inWord = true; i += 2; continue }
    if (c === '$' && s[i + 1] === '(') { i += 2; capture('(', ')'); word += '$(…)'; inWord = true; continue }
    if (c === '`') { i++; capture('`', '`'); word += '`…`'; inWord = true; continue }
    if (c === ' ' || c === '\t' || c === '\r') { push(); i++; continue }
    const two = s.slice(i, i + 2)
    if (two === '&&' || two === '||') { push(); tokens.push(two); i += 2; continue }
    if (c === '>' || (c === '&' && s[i + 1] === '>')) {
      const fd = /^\d+$/.test(word) ? word : ''
      if (fd) { word = ''; inWord = false } else push()
      let op = c === '&' ? '&>' : '>'
      i += c === '&' ? 2 : 1
      while (s[i] === '>' || s[i] === '|' || s[i] === '&') op += s[i++]
      tokens.push(fd + op)
      continue
    }
    if (c === '<') { push(); tokens.push('<'); i++; continue }
    if (SEPARATORS.has(c)) { push(); tokens.push(c); i++; continue }
    word += c
    inWord = true
    i++
  }
  push()
  return { tokens, nested }
}

const isRedirect = (t: string) => /^\d*(&?>>?\|?&?)$/.test(t) && t.includes('>')

function stripPrefixes(seg: string[]): string[] {
  let i = 0
  while (i < seg.length && (PREFIXES.has(basename(seg[i])) || /^[A-Za-z_][A-Za-z0-9_]*=/.test(seg[i]) || (i > 0 && PREFIXES.has(basename(seg[i - 1])) && seg[i].startsWith('-')))) i++
  return seg.slice(i)
}

function gitForbidden(seg: string[], cwd: string | null, inside: (p: string) => boolean): string | null {
  let i = 1
  while (i < seg.length && seg[i].startsWith('-')) {
    const opt = seg[i]
    if (opt === '-C') {
      const dir = seg[i + 1] ?? ''
      if (!cwd && !isAbsolute(dir)) return 'git -C from an unknown directory'
      if (!inside(isAbsolute(dir) ? dir : resolve(cwd!, dir))) return 'git outside your worktree'
      i += 2
    } else if (opt === '-c') {
      if (/^alias\./i.test(seg[i + 1] ?? '')) return 'git aliases are not allowed in agent sessions'
      i += 2
    } else if (opt.startsWith('--git-dir') || opt.startsWith('--work-tree') || opt.startsWith('--namespace')) {
      return 'git outside your worktree'
    } else i++
  }
  const sub = seg[i]
  const args = seg.slice(i + 1)
  if (sub === 'push') return 'agents never push; the manager integrates your branch'
  if (['update-ref', 'symbolic-ref', 'replace', 'worktree', 'filter-branch'].includes(sub)) return `git ${sub} is reserved for the manager`
  if (sub === 'branch' && args.some((a) => /^-(f|D|d|M|m|C|c)$|^--(force|delete|move|copy)$/.test(a))) return 'git branch rewrites are reserved for the manager'
  if ((sub === 'checkout' || sub === 'switch') && args.some((a) => a === '-B' || a === '-C' || a === '--force-create')) return 'force-resetting branches is reserved for the manager'
  if (sub === 'config' && args.some((a) => /^alias\./i.test(a))) return 'git aliases are not allowed in agent sessions'
  return null
}

/** What a command would do that the guard cares about. `inside` answers "is this path in my worktree". */
export function analyze(command: string, cwd: string, inside: (p: string) => boolean, depth = 0): Analysis {
  const out: Analysis = { forbidden: null, targets: [] }
  if (depth > 4) return { forbidden: 'command nesting too deep', targets: [] }
  const { tokens, nested } = tokenize(command)
  const merge = (a: Analysis) => { out.forbidden ??= a.forbidden; out.targets.push(...a.targets) }
  for (const n of nested) merge(analyze(n, cwd, inside, depth + 1))
  let cur: string | null = cwd
  let seg: string[] = []
  const flush = () => {
    const s = stripPrefixes(seg)
    seg = []
    if (!s.length) return
    const cmd = basename(s[0])
    const words: string[] = []
    for (let k = 0; k < s.length; k++) {
      if (isRedirect(s[k])) {
        const t = s[k + 1]
        if (t && !s[k].endsWith('&') && !t.startsWith('&') && t !== '/dev/null') out.targets.push({ path: t, cwd: cur })
        k++
      } else if (s[k] !== '<') words.push(s[k])
    }
    if (cmd === 'cd') {
      const dir = words[1] ?? ''
      cur = !dir || dir.includes('$') || dir.includes('…') ? null : cur && !isAbsolute(dir) ? resolve(cur, dir) : isAbsolute(dir) ? dir : null
      return
    }
    if (cmd === 'git') out.forbidden ??= gitForbidden(words, cur, inside)
    if (cmd === 'gh' && words[1] === 'pr' && ['create', 'merge'].includes(words[2])) out.forbidden ??= 'agents never open or merge PRs'
    if (SPAWNERS.has(cmd)) out.forbidden ??= 'agents never start other agents or Claude sessions'
    if (SHELLS.has(cmd)) {
      const c = words.indexOf('-c')
      if (c >= 0 && words[c + 1]) merge(analyze(words[c + 1], cur ?? cwd, inside, depth + 1))
    }
    if (cmd === 'eval') merge(analyze(words.slice(1).join(' '), cur ?? cwd, inside, depth + 1))
    const plain = words.slice(1).filter((a) => !a.startsWith('-'))
    if (cmd === 'tee') plain.forEach((p) => out.targets.push({ path: p, cwd: cur }))
    if (cmd === 'sed' && words.some((a) => a === '-i' || a.startsWith('-i'))) out.targets.push({ path: words[words.length - 1], cwd: cur })
    if (DEST_LAST.has(cmd) && plain.length) out.targets.push({ path: plain[plain.length - 1], cwd: cur })
    if (ALL_ARGS.has(cmd)) plain.forEach((p) => out.targets.push({ path: p, cwd: cur }))
  }
  for (const t of tokens) {
    if (SEPARATORS.has(t)) flush()
    else seg.push(t)
  }
  flush()
  return out
}
