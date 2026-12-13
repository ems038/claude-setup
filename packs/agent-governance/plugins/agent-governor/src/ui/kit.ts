export type Kit = Record<string, (props: Record<string, unknown>) => unknown>
// 'terminal-pixels' = a terminal that draws images (Ghostty, kitty).
export type Surface = 'terminal' | 'terminal-pixels' | 'desktop' | string
