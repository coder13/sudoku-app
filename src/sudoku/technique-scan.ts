import { createCountWorker, type TechniqueCounts, type VariantPosition, type VariantPuzzle, type VariantVisibility } from './engine.ts'
import { CLASSIC_SINGLES, type AnalysisCount } from './puzzle-analysis.ts'
import type { Game } from './game.ts'
import type { SizedGrid } from './grid.ts'

const SCAN_DEBOUNCE_MS = 2000
const MAX_CACHED_POSITIONS = 24
const CLASSIC_PROGRESS_MS = 100
type Results = Readonly<Record<string, AnalysisCount>>
type Report = { counts: TechniqueCounts; results: Results; failed?: boolean }
const emptyCounts: TechniqueCounts = {}
const emptyReport: Report = { counts: emptyCounts, results: emptyCounts }
const reports = new Map<string, Report>()
type ActiveReport = {
  owners: number; start: () => () => void; stop: () => void; progressTimer?: ReturnType<typeof setTimeout>
}
const activeReports = new Map<string, ActiveReport>()
type Scan = { observers: number; pending: Map<string, Promise<number>>; worker: ReturnType<typeof createCountWorker> }
const scans = new Map<string, Scan>()
const listeners = new Map<string, Set<() => void>>()

export function techniqueScanKey(values: string, eliminations?: readonly number[], puzzle?: VariantPuzzle,
  visibility?: VariantVisibility, techniqueOrder?: readonly string[], shades?: string, doublerMarks?: string) {
  const markKey = JSON.stringify([shades ?? null, doublerMarks ?? null])
  const key = `${values}:${eliminations?.join(',') ?? ''}:${puzzle ? JSON.stringify(puzzle) : 'classic'}:${JSON.stringify(techniqueOrder ?? [])}${markKey}`
  return puzzle && visibility ? `${key}:${JSON.stringify(visibility)}` : key
}

export function readTechniqueReport(key: string) {
  return reports.get(key) ?? emptyReport
}

export function cachedTechniqueCounts(key: string) {
  return readTechniqueReport(key).counts
}

function publish(key: string, report: Report, progressive = false) {
  reports.delete(key)
  reports.set(key, report)
  if (reports.size > MAX_CACHED_POSITIONS) {
    const oldest = [...reports.keys()].find(key => !activeReports.has(key))
    if (oldest !== undefined) reports.delete(oldest)
  }
  const active = activeReports.get(key)
  if (!listeners.get(key)?.size) return
  const notify = () => {
    if (active) active.progressTimer = undefined
    listeners.get(key)?.forEach(listener => listener())
  }
  if (progressive && active) active.progressTimer ??= setTimeout(notify, CLASSIC_PROGRESS_MS)
  else {
    clearTimeout(active?.progressTimer)
    notify()
  }
}

function remember(key: string, updated: TechniqueCounts, progressive = false) {
  const old = readTechniqueReport(key)
  const counts = { ...old.counts, ...updated }
  publish(key, { counts, results: old.results === old.counts ? counts : { ...old.results, ...updated } }, progressive)
  return counts
}

/** The enabled tool owns the scan even when its panel is unmounted. */
export function retainTechniqueReport(key: string, start: () => () => void) {
  let active = activeReports.get(key)
  if (!active) {
    active = { owners: 0, start, stop: () => {} }
    activeReports.set(key, active)
    active.stop = start()
  }
  active.owners++
  return () => {
    if (--active.owners) return
    clearTimeout(active.progressTimer)
    activeReports.delete(key)
    active.stop()
  }
}

/** Views only listen for redraws. Changing tabs does not change the scan deadline. */
export function subscribeTechniqueReport(key: string, notify: () => void) {
  const group = listeners.get(key) ?? new Set<() => void>()
  listeners.set(key, group)
  group.add(notify)
  return () => {
    group.delete(notify)
    if (!group.size) listeners.delete(key)
  }
}

export function retryTechniqueReport(key: string) {
  const active = activeReports.get(key)
  if (!active) return
  active.stop()
  active.stop = active.start()
}

export function watchTechniqueScan(values: string, eliminations?: readonly number[], position?: VariantPosition,
  visibility?: VariantVisibility, techniqueOrder?: readonly string[]) {
  const key = techniqueScanKey(values, eliminations, position?.puzzle, visibility, techniqueOrder, position?.shades, position?.doublerMarks)
  const scan = scans.get(key) ?? {
    observers: 0, pending: new Map<string, Promise<number>>(),
    worker: createCountWorker(values, eliminations, position, visibility, techniqueOrder),
  }
  scans.set(key, scan)
  scan.observers++
  let closed = false

  function count(technique: string): Promise<number> {
    if (closed) return Promise.reject(new DOMException('Technique scan closed.', 'AbortError'))
    const cached = cachedTechniqueCounts(key)[technique]
    if (cached) return Promise.resolve(cached.count)
    const pending = scan.pending.get(technique)
    if (pending) return pending
    const request = scan.worker.count(technique).then(count => {
      remember(key, { [technique]: { count } }, !position)
      return count
    }).finally(() => scan.pending.delete(technique))
    scan.pending.set(technique, request)
    return request
  }

  function close() {
    if (closed) return
    closed = true
    if (--scan.observers === 0) {
      scans.delete(key)
      scan.worker.close()
    }
  }
  function countBatch() {
    if (closed) return Promise.reject(new DOMException('Technique scan closed.', 'AbortError'))
    return scan.worker.countBatch().then(results => remember(key, results))
  }
  return { count, countBatch, close }
}

export function startTechniqueReport(key: string, values: string, eliminations: readonly number[] | undefined,
  position: VariantPosition | undefined, order: readonly string[]) {
  const cached = cachedTechniqueCounts(key)
  const missing = order.filter(id => !cached[id])
  if (!missing.length) return () => {}
  if (readTechniqueReport(key).results !== cached) publish(key, { counts: cached, results: cached })
  const watcher = watchTechniqueScan(values, eliminations, position, undefined, order)
  let current = true

  function fail(ids: readonly string[], reason: unknown) {
    if (!current) return
    const error = reason instanceof Error ? reason.message : 'This technique could not be scanned.'
    const report = readTechniqueReport(key)
    publish(key, { ...report, results: { ...report.results, ...Object.fromEntries(ids.map(id => [id, { error }])) } })
  }

  const timer = setTimeout(async () => {
    if (position) {
      try { await watcher.countBatch() } catch (reason) { fail(missing, reason) }
      return
    }
    if (CLASSIC_SINGLES.some(id => !cached[id])) {
      try { await watcher.countBatch() } catch { /* Retry individual counts below. */ }
    }
    for (const technique of missing) {
      if (!current) return
      if (cachedTechniqueCounts(key)[technique]) continue
      try { await watcher.count(technique) } catch (reason) { fail([technique], reason) }
    }
  }, SCAN_DEBOUNCE_MS)
  return () => { current = false; clearTimeout(timer); watcher.close() }
}

export type SizedTechniqueScan = Pick<Game, 'algebraic' | 'sized'> & {
  grid: SizedGrid; values: string; eliminations?: readonly number[]; techniques: readonly string[]
}

export function startSizedTechniqueReport(key: string, request: SizedTechniqueScan) {
  const cached = cachedTechniqueCounts(key)
  if (request.techniques.every(id => cached[id])) return () => {}
  let worker: Worker | undefined
  const fail = () => publish(key, { ...emptyReport, failed: true })
  const timer = setTimeout(() => {
    try {
      worker = new Worker(new URL('./sized-finder.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = ({ data }: MessageEvent<TechniqueCounts | null>) => {
        if (data) remember(key, data)
        else fail()
      }
      worker.onerror = worker.onmessageerror = fail
      worker.postMessage(request)
    } catch { fail() }
  }, SCAN_DEBOUNCE_MS)
  return () => { clearTimeout(timer); worker?.terminate() }
}
