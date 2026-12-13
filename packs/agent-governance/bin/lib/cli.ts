// Shared entry-point plumbing of the agent-* CLIs.

/** Root of the git repository around the cwd, or the cwd outside a repository. */
export async function projectRoot(): Promise<string> {
  return (await Bun.$`git rev-parse --show-toplevel`.quiet().nothrow().text()).trim() || process.cwd()
}

/** Prints `out` (stdout on success, stderr otherwise) and exits with `code`. */
export function finish(res: { code: number; out: string }): never {
  console[res.code === 0 ? 'log' : 'error'](res.out)
  process.exit(res.code)
}
