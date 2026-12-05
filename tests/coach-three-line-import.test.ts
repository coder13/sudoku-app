import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { assertVariantCompletion } from './helpers/variant-truth.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

const fixture = JSON.parse(readFileSync(new URL('./fixtures/coach-3line-H8Fe.json', import.meta.url), 'utf8')) as {
  code: string
  solution: string
}

useWasmWorker()

test('published Coach H8Fe keeps its Whispers, Entropic, and Region Sum lines', async () => {
  const imported = await detectPuzzle(fixture.code)
  assert.equal(imported.format, 'Sudoku Coach')
  assert.equal(imported.givens, '0'.repeat(81))
  assert.equal(imported.variant?.id, 'mixed')
  assert.equal(imported.title, '3-line Puzzle')
  assert.equal(imported.authoredSolution, fixture.solution)
  assert.equal(imported.authoredSolutionOnly, true)
  assert.deepEqual(imported.variant?.puzzle.rules, [
    { type: 'whispers', cells: [63, 54, 46, 36, 27, 19, 20, 21, 31, 30, 39, 48, 57, 65, 74, 64], minDifference: 5 },
    { type: 'entropic', cells: [2, 11, 12, 13, 14, 24, 32, 40, 49, 58, 67, 77, 78, 79] },
    { type: 'region-sum', cells: [3, 4, 5, 6, 16, 25, 34, 42, 41, 50, 59, 68, 69, 70, 62, 53, 44, 35, 26, 17, 8], groupByRegion: false },
  ])
  assert.ok(imported.variant)
  assertVariantCompletion(imported.variant.puzzle, fixture.solution)
  const preview = await prepareImportedPuzzle(fixture.code, [], { deferRating: true })
  assert.equal(preview.game.variant?.solution, fixture.solution)
  assert.equal(preview.game.uniquenessProof, undefined)
})
