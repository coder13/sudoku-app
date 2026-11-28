import { Button } from './Button'
import { Download } from 'lucide-react'
import { useEffect, useState } from 'react'
import { MotionSurface } from './Presence'

export type AppUpdateCheckResult = 'available' | 'current' | 'unavailable' | 'error'

export async function checkForAppUpdate(): Promise<AppUpdateCheckResult> {
  if (!('serviceWorker' in navigator)) return 'unavailable'

  try {
    const registration = await navigator.serviceWorker.getRegistration()
    if (!registration) return 'unavailable'
    if (registration.waiting) return 'available'

    let foundUpdate = false
    let resolveInstall!: (result: AppUpdateCheckResult) => void
    const installResult = new Promise<AppUpdateCheckResult>((resolve) => { resolveInstall = resolve })
    const workerListeners = new Map<ServiceWorker, () => void>()
    let timeout: ReturnType<typeof setTimeout> | undefined
    let settled = false

    const cleanup = () => {
      registration.removeEventListener('updatefound', handleUpdateFound)
      workerListeners.forEach((remove, worker) => worker.removeEventListener('statechange', remove))
      workerListeners.clear()
      if (timeout !== undefined) clearTimeout(timeout)
    }
    const finish = (result: AppUpdateCheckResult) => {
      if (settled) return
      settled = true
      cleanup()
      resolveInstall(result)
    }
    const watchWorker = (worker: ServiceWorker | null) => {
      if (!worker || workerListeners.has(worker)) return
      foundUpdate = true
      const onStateChange = () => {
        if (worker.state === 'installed') {
          finish(registration.waiting ? 'available' : 'current')
        } else if (worker.state === 'redundant') {
          finish('error')
        }
      }
      worker.addEventListener('statechange', onStateChange)
      workerListeners.set(worker, onStateChange)
      onStateChange()
    }
    const handleUpdateFound = () => watchWorker(registration.installing)
    registration.addEventListener('updatefound', handleUpdateFound)
    timeout = setTimeout(() => finish('error'), 30_000)
    watchWorker(registration.installing)

    const updateResult = await Promise.race([
      registration.update().then(() => null, () => 'error' as const),
      installResult,
    ])
    if (updateResult !== null) {
      finish(updateResult)
      return await installResult
    }

    if (registration.waiting) {
      finish('available')
      return await installResult
    }
    watchWorker(registration.installing)
    if (!foundUpdate) {
      finish('current')
      return await installResult
    }

    return await installResult
  } catch {
    return 'error'
  }
}

export function OfflineUpdates() {
  const [updateWorker, setUpdateWorker] = useState<ServiceWorker | null>(null)
  const [updating, setUpdating] = useState(false)

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const { hostname } = window.location
    const local = import.meta.env.DEV || hostname === 'localhost' || hostname.endsWith('.localhost') ||
      hostname === '[::1]' || /^127(?:\.\d+){3}$/.test(hostname) || !hostname.includes('.')
    if (local) {
      setUpdateWorker(null)
      const controlled = Boolean(navigator.serviceWorker.controller)
      void Promise.all([
        navigator.serviceWorker.getRegistrations().then((registrations) =>
          Promise.all(registrations.map((registration) => registration.unregister()))),
        'caches' in window ? caches.keys().then((keys) => Promise.all(keys
          .filter((key) => key.startsWith('sudoku-app-shell-') || key.startsWith('gridroom-shell-'))
          .map((key) => caches.delete(key)))) : Promise.resolve(),
      ]).then(() => {
        // The current document stays controlled until navigation even after its worker is unregistered.
        if (controlled) window.location.reload()
      })
      return
    }
    if (import.meta.env.PROD) {
      let disposed = false
      let reloading = false
      let controlled = Boolean(navigator.serviceWorker.controller)
      const removeInstallingListeners = new Set<() => void>()
      const handleControllerChange = () => {
        if (!controlled) {
          controlled = true
          return
        }
        if (reloading) return
        reloading = true
        window.location.reload()
      }
      navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange)

      let removeRegistrationListeners = () => {}
      void navigator.serviceWorker.register('/sw.js').then((registration) => {
        if (disposed) return
        const offer = (worker: ServiceWorker | null) => {
          if (worker && navigator.serviceWorker.controller) setUpdateWorker(worker)
        }
        const watchInstalling = () => {
          const installing = registration.installing
          if (!installing) return
          const handleStateChange = () => {
            if (installing.state === 'installed') offer(registration.waiting ?? installing)
          }
          installing.addEventListener('statechange', handleStateChange)
          removeInstallingListeners.add(() => installing.removeEventListener('statechange', handleStateChange))
        }
        const checkForUpdate = () => {
          if (document.visibilityState === 'visible') void registration.update().catch(() => {})
        }
        offer(registration.waiting)
        registration.addEventListener('updatefound', watchInstalling)
        watchInstalling()
        document.addEventListener('visibilitychange', checkForUpdate)
        removeRegistrationListeners = () => {
          registration.removeEventListener('updatefound', watchInstalling)
          document.removeEventListener('visibilitychange', checkForUpdate)
        }
      }).catch(() => { /* Local saves remain available when service workers are blocked. */ })
      return () => {
        disposed = true
        navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange)
        removeRegistrationListeners()
        removeInstallingListeners.forEach((remove) => remove())
      }
    }
  }, [])

  function installUpdate() {
    if (!updateWorker || updating) return
    setUpdating(true)
    updateWorker.postMessage({ type: 'SKIP_WAITING' })
  }

  return <UpdatePrompt open={Boolean(updateWorker)} updating={updating} onDismiss={() => setUpdateWorker(null)} onUpdate={installUpdate} />
}

export function UpdatePrompt({ open = true, updating, onDismiss, onUpdate }: {
  open?: boolean; updating: boolean; onDismiss: () => void; onUpdate: () => void
}) {
  return (
    <MotionSurface>{open && <aside className="update-prompt" role="dialog" aria-labelledby="update-title" aria-describedby="update-description">
      <span className="update-prompt-icon" aria-hidden="true"><Download size={20} /></span>
      <span className="update-prompt-copy">
        <strong id="update-title">App update ready</strong>
        <small id="update-description">A newer offline version is ready to use.</small>
      </span>
      <span className="update-prompt-actions">
        <Button disabled={updating} onClick={onDismiss}>Later</Button>
        <Button variant="primary" disabled={updating} onClick={onUpdate}>{updating ? 'Updating…' : 'Update app'}</Button>
      </span>
    </aside>}</MotionSurface>
  )
}
