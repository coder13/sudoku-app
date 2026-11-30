import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { EngineResponse } from '../src/sudoku/engine.ts'
import { readTechniqueReport, retainTechniqueReport, startTechniqueReport, subscribeTechniqueReport, techniqueScanKey } from '../src/sudoku/technique-scan.ts'

test('the enabled tool debounces work for two seconds independently of its visible views', async (t) => {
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
  const enable = (masks?: number[]) => {
    const reportKey = techniqueScanKey(values, masks, position.puzzle, undefined, order, position.shades)
    return retainTechniqueReport(reportKey, () => startTechniqueReport(reportKey, values, masks, position, order))
  }
  const obsolete = enable([1])
  t.mock.timers.tick(1900)
  obsolete()
  const first = enable()
  const second = enable()
  t.mock.timers.tick(1999)
  assert.equal(calls, 0)
  const hide = subscribeTechniqueReport(key, () => { updates++ })
  hide()
  t.mock.timers.tick(1)
  assert.equal(calls, 1, 'a hidden enabled tab still scans')
  first()
  assert.equal(closed, 0)
  second()
  assert.equal(closed, 1, 'toggling the tool off cancels the in-flight scan')
  reply!()
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(readTechniqueReport(key).results, {})
  const finish = enable()
  t.mock.timers.tick(2000)
  reply!()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(updates, 0, 'the hidden scan does not redraw a panel')
  assert.deepEqual(readTechniqueReport(key).results, { xv: { count: 3 }, 'anti-king': { count: 0 } })
  finish()
  const reopen = enable()
  t.mock.timers.tick(2000)
  assert.equal(calls, 2)
  reopen()
})
