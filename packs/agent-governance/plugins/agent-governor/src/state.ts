import type { PhaseHeader } from './phase.ts'

export const state: { header: PhaseHeader | null; headerError: string | null; cwd: string; ralphToken: boolean } = {
  header: null,
  headerError: null,
  cwd: '',
  ralphToken: false,
}
