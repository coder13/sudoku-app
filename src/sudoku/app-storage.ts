const offlineCachePrefixes = ['sudoku-app-shell-', 'gridroom-shell-']

export type AppStorageSnapshot = {
  usage: number | null
  quota: number | null
  offlineFileCount: number | null
}

function finiteBytes(value: number | undefined) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
}

async function offlineCacheNames() {
  if (typeof caches === 'undefined') return null
  const names = await caches.keys()
  return names.filter(name => offlineCachePrefixes.some(prefix => name.startsWith(prefix)))
}

export async function readAppStorage(): Promise<AppStorageSnapshot> {
  let usage: number | null = null
  let quota: number | null = null
  let offlineFileCount: number | null = null

  try {
    const estimate = await navigator.storage?.estimate()
    usage = finiteBytes(estimate?.usage)
    quota = finiteBytes(estimate?.quota)
  } catch { /* Some browsers do not provide storage estimates. */ }

  try {
    const names = await offlineCacheNames()
    if (names) {
      const requests = await Promise.all(names.map(async name => (await caches.open(name)).keys()))
      offlineFileCount = requests.reduce((count, entries) => count + entries.length, 0)
    }
  } catch { /* Storage estimates remain useful without cache details. */ }

  return { usage, quota, offlineFileCount }
}

export async function clearOfflineAppFiles() {
  const names = await offlineCacheNames()
  if (!names) throw new Error('Offline files cannot be managed in this browser.')
  await Promise.all(names.map(name => caches.delete(name)))
}
