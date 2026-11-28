import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runEngine } from '../src/sudoku/engine.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { assertVariantCompletion } from './helpers/variant-truth.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

useWasmWorker()

const { sources } = JSON.parse(readFileSync(new URL('./fixtures/coach-import-followup.json', import.meta.url), 'utf8')) as {
  sources: { id: string; code: string }[]
}

test('the supplied Coach codes preserve their complete mixed rules and authored artwork in the engine', async () => {
  assert.equal(sources.length, 2)
  const [antiChess, lineArtwork] = await Promise.all(sources.map(async source => ({
    source,
    imported: await detectPuzzle(source.code),
  })))

  assert.equal(antiChess.imported.variant?.puzzle.rules?.map(rule => rule.type).join(','),
    'anti-knight,anti-king,non-consecutive')
  assert.deepEqual(antiChess.imported.givenCellColors && Object.keys(antiChess.imported.givenCellColors).sort(),
    ['0', '12', '24', '28', '3', '40', '52', '56', '68', '80'])
  assert.equal(antiChess.imported.authoredArtwork, undefined)

  assert.equal(lineArtwork.imported.variant?.puzzle.rules?.length, 15)
  assert.deepEqual(lineArtwork.imported.variant?.puzzle.rules?.map(rule => rule.type), [
    'extra-house', 'extra-house', 'extra-house', 'entropic', 'kropki', 'kropki', 'xv',
    'whispers', 'whispers', 'whispers', 'pill-arrow', 'quadruple', 'quadruple', 'quadruple', 'quadruple',
  ])
  assert.deepEqual(lineArtwork.imported.authoredArtwork, [
    { type: 'divider', points: Array.from({ length: 10 }, (_, column) => [column, 3]), thickness: .07 },
    { type: 'divider', points: Array.from({ length: 10 }, (_, row) => [6, 9 - row]), thickness: .07 },
    { type: 'divider', points: [[6, 6], [7, 6], [8, 6], [9, 6]], thickness: .07 },
  ])

  for (const { source, imported } of [antiChess, lineArtwork]) {
    assert.ok(imported.variant, `${source.id} should import as a playable mixed puzzle`)
    const result = await runEngine({ type: 'variant', operation: 'solve-unique', position: { puzzle: imported.variant.puzzle } })
    assert.equal(result.status, 'unique', `${source.id} should have one solution with every imported rule active`)
    const { game } = await prepareImportedPuzzle(source.code)
    assert.equal(game.variant?.solution, result.solution, `${source.id} preview should retain the engine-verified solution`)
    assertVariantCompletion(imported.variant.puzzle, result.solution)
  }

  for (const type of ['anti-knight', 'anti-king', 'non-consecutive'] as const) {
    const rules = antiChess.imported.variant!.puzzle.rules!.filter(rule => rule.type !== type)
    const result = await runEngine({ type: 'variant', operation: 'solve-unique', position: {
      puzzle: { ...antiChess.imported.variant!.puzzle, rules },
    } })
    assert.equal(result.status, 'multiple', `the first source should need its ${type} rule for uniqueness`)
  }
})
