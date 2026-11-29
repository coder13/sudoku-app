import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { enter } from '../src/sudoku/game.ts'
import { detectPuzzle } from '../src/sudoku/puzzle-import.ts'
import { prepareImportedPuzzle } from '../src/sudoku/puzzle-preview.ts'
import { parsePuzzleExport, puzzleExportText } from '../src/sudoku/puzzle-sharing.ts'
import { readGame } from '../src/sudoku/storage.ts'
import { useWasmWorker } from './helpers/wasm-worker.ts'

const code = readFileSync(new URL('./fixtures/sudokupad-ambiguous-lines.scl', import.meta.url), 'utf8').trim()
const solution = '183456729267893541954271836429568317578319462631724985745632198812947653396185274'
const sourceLines = [
  [17, 26, 35, 44, 53, 62, 71, 80],
  [79, 78, 77, 76, 75, 74, 73],
  [72, 63, 54, 45, 36, 27, 18, 9],
  [10, 11, 12],
  [19, 28, 37],
  [29, 38, 47],
  [31, 40, 49, 58, 67],
  [68, 69, 70],
  [51, 42, 33],
  [52, 43, 34],
  [0, 1, 2, 3, 4, 5, 6, 7, 8],
]

useWasmWorker()

test('#640 imports the published ambiguous-line puzzle through preview, play, save, and share', async () => {
  const imported = await detectPuzzle(code)
  assert.equal(imported.format, 'SudokuPad')
  assert.equal(imported.title, "Two Out of Three Ain't Bad")
  assert.equal(imported.givens, '0'.repeat(81))
  assert.equal(imported.authoredSolution, solution)
  assert.equal(imported.authoredSolutionOnly, true)
  assert.equal(imported.variant?.id, 'mixed')

  const rules = imported.variant?.puzzle.rules ?? []
  const cages = rules.find(rule => rule.type === 'killer-cages')
  const ambiguous = rules.find(rule => rule.type === 'ambiguous-lines')
  assert.ok(cages && cages.type === 'killer-cages')
  assert.ok(ambiguous && ambiguous.type === 'ambiguous-lines')
  assert.deepEqual(cages.cages, [
    { cells: [3, 4], sum: 9 },
    { cells: [67, 76], sum: 12 },
    { cells: [72, 73], sum: 12 },
    { cells: [19, 20], sum: 9 },
    { cells: [24, 33], sum: 11 },
  ])
  assert.deepEqual(ambiguous.lines.map(line => line.cells), sourceLines)
  assert.ok(ambiguous.lines.every(line => line.exactly === 2 &&
    line.interpretations.join(',') === 'modular,entropic,parity-line'))
  assert.ok(ambiguous.lines.some(line => line.cells.includes(73)) && cages.cages.some(cage => cage.cells.includes(73)),
    'the published R9C2 crossing keeps its Killer cage and ambiguous line')

  const preview = await prepareImportedPuzzle(code, [], { deferRating: true })
  assert.ok(preview.game.variant)
  assert.deepEqual(preview.game.variant.puzzle, imported.variant?.puzzle)
  assert.equal(preview.game.variant.solution, solution)

  const played = enter(preview.game, [0], 'value', 1)
  assert.equal(played.position.entries[0], '1')
  const restored = readGame(played.id, JSON.stringify(played))
  assert.ok(restored)
  assert.deepEqual(restored.variant, played.variant)
  assert.equal(restored.position.entries, played.position.entries)

  const exported = parsePuzzleExport(puzzleExportText(played))
  assert.deepEqual(exported.variant, { id: 'mixed', puzzle: imported.variant?.puzzle })
})
