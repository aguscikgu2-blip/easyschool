export type ApiMetric = { kind: 'api'; action: string; durationMs: number }
export type RenderMetric = { kind: 'render'; name: 'app-shell' | 'dashboard'; durationMs: number }

function emit(metric: ApiMetric | RenderMetric): void {
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    window.dispatchEvent(new CustomEvent('easyschool:metric', { detail: metric }))
  }
}

export function markStartup(): void {
  if (typeof performance !== 'undefined') performance.mark('easyschool-startup')
}

export function reportRenderMetric(name: RenderMetric['name']): void {
  if (typeof performance === 'undefined') return
  const start = performance.getEntriesByName('easyschool-startup', 'mark')[0]
  if (start) emit({ kind: 'render', name, durationMs: Math.round(performance.now() - start.startTime) })
}

export function reportApiMetric(action: string, durationMs: number): void {
  emit({ kind: 'api', action, durationMs: Math.round(durationMs) })
}
