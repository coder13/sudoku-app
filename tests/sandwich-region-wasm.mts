import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { runEngine } from '../src/sudoku/engine.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

useWasmWorker()

const fixture = JSON.parse(readFileSync(new URL('./fixtures/coach-outside-of-the-box-9J9J.json', import.meta.url), 'utf8')) as {
  puzzleCode: string
  solution: string
}

test('the Wasm engine enforces both unknown Sandwich totals with the marked cells', async () => {
  const imported = await detectPuzzle(fixture.puzzleCode)
  assert.ok(imported.variant)
  const puzzle = imported.variant.puzzle
  assert.equal(await runEngine({
    type: 'variant',
    operation: 'analyze',
    position: { puzzle, entries: fixture.solution },
  }), 'unique')

  const sandwichRegion = puzzle.rules?.find(rule => rule.type === 'sandwich-region')
  assert.ok(sandwichRegion && sandwichRegion.type === 'sandwich-region')
  const changedPuzzle = {
    ...puzzle,
    rules: puzzle.rules?.map(rule => rule === sandwichRegion ? {
      ...rule,
      clues: [{ direction: 'south' as const, cells: [0, 9, 18, 27, 36, 45, 54, 63, 72] }, rule.clues[1]],
    } : rule),
  }
  assert.equal(await runEngine({
    type: 'variant',
    operation: 'analyze',
    position: { puzzle: changedPuzzle, entries: fixture.solution },
  }), 'conflict')
})
