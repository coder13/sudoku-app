import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { runEngine } from '../src/sudoku/engine.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-halvers-region-sum.scl', import.meta.url), 'utf8').trim()
const solution = '465897231839215746172634895924576183618329457753148629386451972291783564547962318'

useWasmWorker()

test('the published Halvers Region Sum completion has one Halver assignment', async () => {
  const imported = await detectPuzzle(code)
  assert.ok(imported.variant)
  assert.equal(imported.authoredSolution, solution)
  const position = { puzzle: imported.variant.puzzle, entries: solution }
  assert.equal(await runEngine({ type: 'variant', operation: 'analyze', position, maxNodes: 100_000 }), 'unique')
  assert.deepEqual(await runEngine({ type: 'variant', operation: 'solve-unique', position, maxNodes: 100_000 }),
    { status: 'unique', solution })
  const preview = await prepareImportedPuzzle(code, [], { deferRating: true })
  assert.equal(preview.game.variant?.solution, solution)
})
