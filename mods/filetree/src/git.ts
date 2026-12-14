// git argv builders and parsers. Argv arrays only, every path after `--`, NUL-separated output (-z) so
// spaces, unicode and newlines in names come through unquoted.
export type GitCode = 'M' | 'A' | 'D' | 'R' | '?' | 'U'

// Hardened: pathspecs are literal, no optional index lock, no fsmonitor hook from the repo's config.
const git = (root: string, ...args: string[]) => ['git', '--literal-pathspecs', '--no-optional-locks', '-c', 'core.fsmonitor=false', '-C', root, ...args]
export const rootArgv = (cwd: string) => git(cwd, 'rev-parse', '--show-toplevel')
export const lsFilesArgv = (root: string) => git(root, 'ls-files', '-z', '-co', '--exclude-standard')
// Without --untracked-files=all a new folder is one `? dir/` line and its files never get their `?`.
export const statusArgv = (root: string) => git(root, 'status', '--porcelain=v2', '-z', '--branch', '--untracked-files=all')
export const logArgv = (root: string, since: string) => git(root, 'log', '-z', '--name-only', '--format=', `--since=${since}`)
// No external diff or textconv driver: the repo's config cannot run a program through the preview.
export const diffArgv = (root: string, path: string) => git(root, 'diff', '--no-ext-diff', '--no-textconv', 'HEAD', '--', path)

// `git <subcommand> failed: <first stderr line>` for the pane's error line.
export const failure = (argv: string[], stderr: string) => `git ${argv[argv.indexOf('-C') + 2]} failed: ${stderr.trim().split('\n')[0] || 'exit status'}`

export const parseLsFiles = (out: string): string[] => [...new Set(out.split('\0').filter(Boolean))]

// `<n>` space-separated fields, then the path (which may itself hold spaces).
const after = (line: string, n: number) => { let i = 0; for (let k = 0; k < n; k++) i = line.indexOf(' ', i) + 1; return line.slice(i) }

export function parseStatus(out: string): { branch: string; files: Map<string, GitCode> } {
  const files = new Map<string, GitCode>()
  let branch = ''
  const parts = out.split('\0')
  for (let i = 0; i < parts.length; i++) {
    const line = parts[i]
    if (line.startsWith('# branch.head ')) branch = line.slice(14)
    else if (line.startsWith('1 ')) {
      const xy = line.slice(2, 4)
      files.set(after(line, 8), xy.includes('D') ? 'D' : xy[0] === 'A' ? 'A' : 'M')
    } else if (line.startsWith('2 ')) { files.set(after(line, 9), 'R'); i++ } // the next field is the original path
    else if (line.startsWith('u ')) files.set(after(line, 10), 'U')
    else if (line.startsWith('? ')) files.set(line.slice(2), '?')
  }
  return { branch, files }
}

// With -z, names are NUL-terminated; the empty --format= leaves a newline before each commit's names.
export const parseLog = (out: string): Set<string> => new Set(out.split('\0').map((p) => p.replace(/^\n+|\n+$/g, '')).filter(Boolean))
