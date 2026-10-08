export type Kit = Record<string, (props: Record<string, unknown>) => unknown>
export type Surface = 'terminal' | 'desktop' | string
