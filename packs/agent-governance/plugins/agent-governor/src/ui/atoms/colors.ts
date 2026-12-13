export const TOUCH_COLOR = { read: '#b392f0', edited: '#f0883e', uncommitted: '#e3c379' } as const
export const LEVEL_COLOR = { ok: '#3fb950', warn: '#d29922', alert: '#f85149' } as const
// Tokyo Night accents, matching the Ghostty theme the panes sit on.
export const THEME = { blue: '#7aa2f7', purple: '#bb9af7', cyan: '#7dcfff', amber: '#e0af68', track: '#2a2e42' } as const

export function mix(a: string, b: string, t: number): string {
  const k = Math.max(0, Math.min(1, t))
  const ch = (s: string, i: number) => parseInt(s.slice(1 + i * 2, 3 + i * 2), 16)
  return `#${[0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * k).toString(16).padStart(2, '0')).join('')}`
}
