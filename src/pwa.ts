let waiting: ServiceWorker | null = null
const listeners = new Set<() => void>()
const announce = (w: ServiceWorker) => { waiting = w; listeners.forEach((l) => l()) }

export function onUpdateReady(cb: () => void) {
  listeners.add(cb)
  if (waiting) cb()
  return () => { listeners.delete(cb) }
}

/** The new version starts only when the user asks, never in the middle of an entry. */
export function applyUpdate() {
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true })
  waiting?.postMessage('update-now')
}

export async function registerOffline() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  try {
    const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    const watch = (w: ServiceWorker | null) => w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) announce(w) })
    if (reg.waiting && navigator.serviceWorker.controller) announce(reg.waiting)
    watch(reg.installing)
    reg.addEventListener('updatefound', () => watch(reg.installing))
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void reg.update().catch(() => {}) })
  } catch (e) { console.warn('Offline mode is not available here', e) }
}
