import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runEngine } from '../src/sudoku/engine.ts'
import { hasUniquenessProof, uniquenessKey } from '../src/sudoku/game.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { parsePuzzleExport, puzzleDefinitionForSharing, puzzleExportText } from '../src/sudoku/puzzle-sharing.ts'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { swapTwoGivenClues, twoWrongGivensForSolution, validTwoWrongGivens } from '../src/sudoku/two-wrong-givens.ts'
import { syncRequest } from '../src/sudoku/sync-engine.ts'
import { syncDatabase } from './helpers/sync-database.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

const source = JSON.parse(readFileSync(new URL('./fixtures/coach-two-suspects-CpDF.json', import.meta.url), 'utf8')) as {
  source: string; title: string; description: string; solution: string; puzzleCode: string
}

useWasmWorker()

test('imports the Coach two-suspect source as authored clues', async () => {
  const imported = await detectPuzzle(source.puzzleCode)
  assert.equal(imported.format, 'Sudoku Coach')
  assert.equal(imported.title, source.title)
  assert.equal(imported.givens, '0'.repeat(81))
  assert.equal(imported.authoredSolution, source.solution)
  assert.deepEqual(imported.twoWrongGivens, {
    authoredGivens: '006500030000030040700000210014000005000600000657200080903018070000070500001003009',
  })

  const { game } = await prepareImportedPuzzle(source.puzzleCode, [], { deferRating: true })
  assert.deepEqual(game.twoWrongGivens, imported.twoWrongGivens)
  assert.equal(game.givens, '0'.repeat(81))
  assert.equal(hasUniquenessProof(game), false)
})

test('only the crossed clues give the authored solution', async () => {
  const authoredGivens = '006500030000030040700000210014000005000600000657200080903018070000070500001003009'
  const pair = twoWrongGivensForSolution(authoredGivens, source.solution)
  assert.deepEqual(pair, [3, 25])
  const correctedGivens = swapTwoGivenClues(authoredGivens, pair!)
  assert.ok(correctedGivens && [...correctedGivens].every((digit, cell) => digit === '0' || digit === source.solution[cell]))
  assert.equal(await runEngine({ type: 'analyze', values: correctedGivens! }), 'unique')
  const wrongSwap = swapTwoGivenClues(authoredGivens, [2, 7])
  assert.ok(wrongSwap)
  assert.notEqual(await runEngine({ type: 'analyze', values: wrongSwap }), 'unique')
  assert.equal(validTwoWrongGivens({ authoredGivens }, '0'.repeat(81)), true)
  assert.equal(validTwoWrongGivens({ authoredGivens, confirmedPair: [3, 25] }, correctedGivens!), true)
  assert.equal(validTwoWrongGivens({ authoredGivens, confirmedPair: [3, 24] }, correctedGivens!), false)
})

test('saves and shares the selected clue pair without including the answer', async () => {
  const imported = await prepareImportedPuzzle(source.puzzleCode, [], { deferRating: true })
  const authoredGivens = imported.game.twoWrongGivens!.authoredGivens
  const correctedGivens = swapTwoGivenClues(authoredGivens, [3, 25])!
  const confirmed = { ...imported.game, givens: correctedGivens,
    twoWrongGivens: { authoredGivens, confirmedPair: [3, 25] as const } }
  const game = { ...confirmed, uniquenessProof: uniquenessKey(confirmed) }
  assert.equal(hasUniquenessProof(game), true)
  const restored = readGame(game.id, JSON.stringify(game))
  assert.ok(restored)
  assert.deepEqual(restored.twoWrongGivens, game.twoWrongGivens)

  const exported = parsePuzzleExport(puzzleExportText(game))
  assert.deepEqual(exported.twoWrongGivens, game.twoWrongGivens)
  assert.equal('solution' in exported, false)

  const { sqlite, fetcher } = syncDatabase()
  try {
    const api = syncRequest(undefined, fetcher)
    const definition = puzzleDefinitionForSharing(game)
    const { id } = await api<{ id: string }>('shares', 'POST', definition)
    assert.deepEqual(await api(`shares/${id}`), JSON.parse(JSON.stringify(definition)))
  } finally {
    sqlite.close()
  }
})
