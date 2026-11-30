import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { EngineResponse } from '../src/sudoku/engine.ts'
import { readTechniqueReport, startTechniqueReport, subscribeTechniqueReport, techniqueScanKey } from '../src/sudoku/technique-scan.ts'

test('visible finders share one report, cancel stale scans and reuse finished counts', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const order = ['xv', 'anti-king']
  const values = '0'.repeat(81)
  const position = { puzzle: { givens: values, rules: [{ type: 'anti-king' as const }] }, shades: '1'.repeat(81) }
  const key = techniqueScanKey(values, undefined, position.puzzle, undefined, order, position.shades)
  let calls = 0
  let closed = 0
  let reply: () => void
  class FakeWorker {
    onmessage?: (message: { data: EngineResponse }) => void
    postMessage({ id }: { id: number }) {
      calls++
      reply = () => this.onmessage?.({ data: { id, value: { xv: { count: 3 }, 'anti-king': { count: 0 } } } })
    }
    terminate() { closed++ }
  }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'Worker')
  Object.defineProperty(globalThis, 'Worker', { value: FakeWorker, configurable: true })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'Worker', original)
    else Reflect.deleteProperty(globalThis, 'Worker')
  })
  let updates = 0
  const subscribe = () => subscribeTechniqueReport(key, () => { updates++ },
    () => startTechniqueReport(key, values, undefined, position, order))
  const quitPreview = subscribe()
  quitPreview()
  t.mock.timers.tick(1000)
  assert.equal(calls, 0)
  const first = subscribe()
  const second = subscribe()
  t.mock.timers.tick(1000)
  assert.equal(calls, 1)
  first()
  assert.equal(closed, 0)
  second()
  assert.equal(closed, 1)
  reply!()
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(readTechniqueReport(key).results, {})
  const finish = subscribe()
  t.mock.timers.tick(1000)
  reply!()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(updates, 1)
  assert.deepEqual(readTechniqueReport(key).results, { xv: { count: 3 }, 'anti-king': { count: 0 } })
  finish()
  const reopen = subscribe()
  t.mock.timers.tick(1000)
  assert.equal(calls, 2)
  reopen()
})
